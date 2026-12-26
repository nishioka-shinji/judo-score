import type { ListMerge, RosterMarks } from "./players-storage";
import { toast } from "./ui";

export interface ListBookOptions {
  store: Storage | null;
  onBroken(): void;
  onExternal(): void;
}

export type ListLoad<S> = { status: "empty"; state: S } | { status: "ok"; state: S } | { status: "invalid" };

export interface ListSpec<T extends { id: string }, S> {
  key: string;
  parse(raw: string | null): ListLoad<S>;
  serialize(state: S): string;
  merge(disk: S, local: S, marks: RosterMarks): ListMerge<S>;
  list(state: S): T[];
  make(items: T[]): S;
  droppedText: string;
  mergedText: string;
}

export class ListBook<T extends { id: string }, S> {
  state: S;
  broken = false;
  private marks = { known: new Set<string>(), dirty: new Set<string>(), deleted: new Set<string>(), reordered: false };

  constructor(
    private readonly spec: ListSpec<T, S>,
    private readonly o: ListBookOptions,
  ) {
    this.state = spec.make([]);
    const loaded = this.readDisk();
    if (loaded.status === "invalid") this.broken = true;
    else this.state = loaded.state;
    this.markSynced();
    addEventListener("storage", (e) => {
      if (!o.store || e.storageArea !== o.store) return;
      if (e.key !== null && e.key !== spec.key) return;
      const disk = this.readDisk();
      if (disk.status === "invalid") {
        if (!this.broken) this.becomeBroken();
        return;
      }
      this.broken = false;
      this.state = this.spec.merge(disk.state, this.state, this.marks).state;
      this.marks.known = new Set(this.spec.list(this.state).map((p) => p.id));
      o.onExternal();
    });
  }

  private readDisk(): ListLoad<S> {
    if (!this.o.store) return { status: "empty", state: this.spec.make([]) };
    try {
      return this.spec.parse(this.o.store.getItem(this.spec.key));
    } catch {
      return { status: "invalid" };
    }
  }

  private markSynced(): void {
    this.marks.known = new Set(this.spec.list(this.state).map((p) => p.id));
    this.marks.dirty.clear();
    this.marks.deleted.clear();
    this.marks.reordered = false;
  }

  private becomeBroken(): void {
    this.broken = true;
    this.o.onBroken();
  }

  commit(): boolean {
    const store = this.o.store;
    if (!store) {
      this.markSynced();
      return true;
    }
    if (this.broken) return false;
    const disk = this.readDisk();
    if (disk.status === "invalid") {
      this.becomeBroken();
      return false;
    }
    const merged = this.spec.merge(disk.state, this.state, this.marks);
    this.state = merged.state;
    try {
      store.setItem(this.spec.key, this.spec.serialize(this.state));
    } catch {
      toast("保存できませんでした。端末の空き容量を確認してください");
      return false;
    }
    this.markSynced();
    if (merged.dropped) toast(this.spec.droppedText);
    else if (merged.merged) toast(this.spec.mergedText);
    return true;
  }

  touch(...ids: string[]): boolean {
    for (const id of ids) this.marks.dirty.add(id);
    return this.commit();
  }

  discard(ids: readonly string[]): void {
    const drop = new Set(ids);
    this.state = this.spec.make(this.spec.list(this.state).filter((p) => !drop.has(p.id)));
    for (const id of ids) this.marks.dirty.delete(id);
  }

  reorder(): void {
    this.marks.reordered = true;
    this.commit();
  }

  remove(id: string): void {
    this.state = this.spec.make(this.spec.list(this.state).filter((p) => p.id !== id));
    this.marks.deleted.add(id);
    this.marks.dirty.delete(id);
    this.commit();
  }

  reset(): void {
    try {
      this.o.store?.removeItem(this.spec.key);
    } catch {}
    this.broken = false;
    this.state = this.spec.make([]);
    this.markSynced();
  }
}
