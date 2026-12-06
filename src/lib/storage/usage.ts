// Storage summary for the library footer (pure): browser estimate split into files, trash and the rest.

export type StorageLevel = 'ok' | 'warn' | 'full';

export type StorageSummary = {
	used: number;
	quota: number;
	/** quota − used, never negative. */
	free: number;
	/** 0..1 */
	ratio: number;
	level: StorageLevel;
	files: number;
	trash: number;
	/** used − files − trash, clamped at 0 (versions, assistant chats, app cache; the estimate is approximate). */
	other: number;
};

export const WARN_AT = 0.8;
export const FULL_AT = 0.95;

export function storageSummary(used: number, quota: number, files: number, trash: number): StorageSummary {
	used = Math.max(0, used || 0);
	quota = Math.max(0, quota || 0);
	const ratio = quota ? Math.min(1, used / quota) : 0;
	return {
		used,
		quota,
		free: Math.max(0, quota - used),
		ratio,
		level: ratio >= FULL_AT ? 'full' : ratio >= WARN_AT ? 'warn' : 'ok',
		files,
		trash,
		other: Math.max(0, used - files - trash)
	};
}
