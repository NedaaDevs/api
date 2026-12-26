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

// Our proxy reaches the API over Docker's private network. Only there is
// cf-connecting-ip believed; from a public address anyone could write it.
export const createClientAddress =
	(behindCloudflare: boolean) =>
	(request: Request, server: AddressSource | null): string => {
		const connection = server
			?.requestIP(request)
			?.address.replace(/^::ffff:(?=\d+\.)/i, "");
		if (!connection) return "unknown";
		if (!behindCloudflare || !isPrivate(connection)) return connection;
		return request.headers.get("cf-connecting-ip")?.trim() || connection;
	};

export const clientAddress = createClientAddress(env.BEHIND_CLOUDFLARE);
