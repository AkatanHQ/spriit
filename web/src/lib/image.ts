export interface PreparedImage {
	dataUrl: string;
	name: string;
	width: number;
	height: number;
}

const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

/**
 * Reads a user-picked image, downsizes it to at most `maxSide` px (keeping transparency), and
 * returns a compact data URL ready to send as `reference_image`.
 */
export async function prepareReferenceImage(file: File, maxSide = 1536): Promise<PreparedImage> {
	if (!ACCEPTED.includes(file.type)) {
		throw new Error('Use a PNG, JPEG, WebP or GIF image.');
	}
	if (file.size > 25 * 1024 * 1024) {
		throw new Error('That image is over 25 MB. Try a smaller one.');
	}

	const bitmap = await createImageBitmap(file);
	const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
	const width = Math.max(1, Math.round(bitmap.width * scale));
	const height = Math.max(1, Math.round(bitmap.height * scale));

	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext('2d')!;
	// Small sprites stay crisp; photos get smooth downscaling.
	ctx.imageSmoothingEnabled = scale < 1;
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(bitmap, 0, 0, width, height);
	bitmap.close();

	// WebP keeps alpha and is far smaller than PNG for photos; browsers without it fall back to PNG.
	const dataUrl = canvas.toDataURL('image/webp', 0.92);
	return { dataUrl, name: file.name || 'pasted image', width, height };
}
