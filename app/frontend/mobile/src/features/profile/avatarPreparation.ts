import { AVATAR_MAX_BYTES, classifyAvatarSize } from './avatarPolicy';
import type { AvatarMime } from './avatarPolicy';
import type { PickedAvatar } from './avatarUpload';

/** The renderer keeps the aspect ratio and never enlarges the original. */
export async function prepareAvatar(
  mimeType: AvatarMime,
  render: (maxEdge: number, mimeType: AvatarMime) => Promise<{ uri: string; blob: Blob }>,
): Promise<PickedAvatar> {
  // PNG retains transparency; WebP is decoded to PNG for cross-platform support.
  const outputType: AvatarMime = mimeType === 'image/jpeg' ? 'image/jpeg' : 'image/png';
  for (let maxEdge = 1536; maxEdge >= 192; maxEdge = Math.floor(maxEdge * 0.75)) {
    const result = await render(maxEdge, outputType);
    // Match the default and legacy server limit, including deployments not yet upgraded.
    const size = classifyAvatarSize(result.blob.size, AVATAR_MAX_BYTES);
    if (size.status === 'ok') {
      return { uri: result.uri, mimeType: outputType, size: size.bytes, blob: result.blob };
    }
    if (size.status !== 'too-large') break;
  }
  throw new Error('无法处理这张图片，请换一张图片重试。');
}
