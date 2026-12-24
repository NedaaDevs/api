import { Elysia } from "elysia";
import { GreetingManifestResponse } from "@/modules/greeting/greeting.schemas";
import { GreetingService } from "@/modules/greeting/greeting.service";

export const greetingModule = new Elysia({
	name: "greetingModule",
	prefix: "/greeting",
	detail: {
		tags: ["Greeting"],
	},
})
	.model({
		"Greeting.Manifest": GreetingManifestResponse,
	})
	.get("/manifest", () => GreetingService.getManifest(), {
		response: "Greeting.Manifest",
	});
