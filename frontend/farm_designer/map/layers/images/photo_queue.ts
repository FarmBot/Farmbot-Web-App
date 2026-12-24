import { TaggedImage } from "farmbot";
import { attachmentInfo } from "./map_image";

const newestFirst = (a: TaggedImage, b: TaggedImage) =>
  Date.parse(b.body.created_at) - Date.parse(a.body.created_at)
  || (b.body.id || 0) - (a.body.id || 0);

// A commit can mount photos from several different paint layers (including
// highlights). Start their requests together once all have registered.
export class PhotoQueue {
  private pending = new Map<() => void, TaggedImage>();
  private failed = new Set<string>();

  constructor(private update: (failed: ReadonlySet<string>) => void) {}

  // Only re-plan the layer when a possible cover fails or recovers.
  report(image: TaggedImage, valid: boolean) {
    const url = image.body.attachment_url;
    const wasValid = !this.failed.has(url);
    if (valid == wasValid ||
      attachmentInfo(image)?.content_type != "image/jpeg") { return; }
    const next = new Set(this.failed);
    if (valid) {
      next.delete(url);
    } else {
      next.add(url);
    }
    this.failed = next;
    this.update(next);
  }

  add(image: TaggedImage, start: () => void) {
    if (!this.pending.size) { queueMicrotask(this.flush); }
    this.pending.set(start, image);
    return () => { this.pending.delete(start); };
  }

  private flush = () => {
    const photos = [...this.pending];
    this.pending.clear();
    photos.sort((a, b) => newestFirst(a[1], b[1]))
      .forEach(([start]) => start());
  };
}
