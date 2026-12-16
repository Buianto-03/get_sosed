import PhotoStorage = require('./photoStorage');

interface FileEntry {
  path: string;
  recursive: boolean;
}

// File changes of one operation. A database transaction does not roll back the
// file system: call rollback() when it fails and commit() after it commits.
// Neither throws; a failed removal is logged and leaves an orphaned file.
class FileChangeSet {
  private readonly created: FileEntry[] = [];
  private readonly obsolete: FileEntry[] = [];

  constructor(
    private readonly storage: Pick<PhotoStorage, 'remove'>,
    private readonly messages: { rollback?: string; commit?: string },
    private readonly logger: Pick<Console, 'error'> = console,
  ) {}

  // A path inside an already tracked directory is removed with that directory.
  trackCreated(path: string, recursive = false) {
    const covered = this.created.some(
      (entry) => entry.recursive && path.startsWith(`${entry.path}/`),
    );
    if (!covered) {
      this.created.push({ path, recursive });
    }
  }

  removeAfterCommit(path: string, recursive = false) {
    this.obsolete.push({ path, recursive });
  }

  async rollback() {
    await this.removeAll(this.created, this.messages.rollback);
  }

  async commit() {
    await this.removeAll(this.obsolete, this.messages.commit);
  }

  private async removeAll(entries: FileEntry[], message: string | undefined) {
    for (const { path, recursive } of entries) {
      try {
        await this.storage.remove(path, recursive);
      } catch (error) {
        this.logger.error(message ?? 'Cannot remove file:', error);
      }
    }
  }
}

export = FileChangeSet;
