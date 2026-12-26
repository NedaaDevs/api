import { BlockList, isIPv6 } from "node:net";
import { env } from "@/config/env";

interface AddressSource {
	requestIP(request: Request): { address: string } | null;
}

const PRIVATE = new BlockList();
PRIVATE.addSubnet("10.0.0.0", 8, "ipv4");
PRIVATE.addSubnet("172.16.0.0", 12, "ipv4");
PRIVATE.addSubnet("192.168.0.0", 16, "ipv4");
PRIVATE.addSubnet("127.0.0.0", 8, "ipv4");
PRIVATE.addAddress("::1", "ipv6");
PRIVATE.addSubnet("fc00::", 7, "ipv6");

const isPrivate = (address: string): boolean =>
	PRIVATE.check(address, isIPv6(address) ? "ipv6" : "ipv4");

const unmap = (address: string): string =>
	address.replace(/^::ffff:(?=\d+\.)/i, "");

// One IPv6 customer holds at least a /64 and can switch address inside it at
// will, so the whole /64 counts as one visitor.
const visitorKey = (address: string): string => {
	if (!isIPv6(address) || address.includes("%")) return address;
	const [head, tail] = new URL(`http://[${address}]`).hostname
		.slice(1, -1)
		.split("::");
	const left = head ? head.split(":") : [];
	const right = tail ? tail.split(":") : [];
	const zeros = Array(8 - left.length - right.length).fill("0");
	return `${[...left, ...zeros, ...right].slice(0, 4).join(":")}::/64`;
};

// Our proxy reaches the API over Docker's private network. Only there is
// cf-connecting-ip believed; from a public address anyone could write it.
export const createClientAddress =
	(behindCloudflare: boolean) =>
	(request: Request, server: AddressSource | null): string => {
		const connection = unmap(server?.requestIP(request)?.address ?? "");
		if (!connection) return "unknown";
		const forwarded =
			behindCloudflare && isPrivate(connection)
				? request.headers.get("cf-connecting-ip")?.trim()
				: undefined;
		return visitorKey(unmap(forwarded || connection));
	};

export const clientAddress = createClientAddress(env.BEHIND_CLOUDFLARE);
