import type {
	AdapterMeta,
	PrayerTimesParams,
	PrayerTimesResult,
} from "@/modules/prayers/adapters/base.adapter";
import {
	getAdapter,
	getDefaultAdapter,
	listAdapters,
} from "@/modules/prayers/adapters/registry";

import {
	bucketCoordinates,
	createCacheKey,
	prayerTimesCache,
} from "@/shared/services/cache";

// biome-ignore lint/complexity/noStaticOnlyClass: follows existing service pattern
export abstract class PrayersService {
	static getProviders(): AdapterMeta[] {
		return listAdapters();
	}

	static async getPrayerTimes(
		params: PrayerTimesParams,
	): Promise<PrayerTimesResult> {
		const [lat, lng] = bucketCoordinates(params.lat, params.lng);
		const bucketed = { ...params, lat, lng };

		// Cache key WITHOUT month - always cache full year
		const cacheKey = createCacheKey("prayers", lat, lng, {
			provider: params.provider ?? "aladhan",
			year: params.year ?? new Date().getFullYear(),
			...params.options,
		});

		let result = prayerTimesCache.get(cacheKey);

		if (!result) {
			const adapter = params.provider
				? getAdapter(params.provider)
				: getDefaultAdapter();

			result = await adapter.getPrayerTimes(bucketed);
			prayerTimesCache.set(cacheKey, result);
		}

		// Filter AFTER cache if month specified
		if (params.month) {
			const startMonth = params.month;
			return {
				...result,
				months: Object.fromEntries(
					Object.entries(result.months).filter(
						([m]) => Number(m) >= startMonth,
					),
				),
			};
		}

		return result;
	}
}
