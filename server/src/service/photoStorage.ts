import { randomUUID } from 'crypto';
import fs = require('fs/promises');

// The only owner of stored photo paths and URLs.
class PhotoStorage {
  constructor(
    private readonly fileSystem: Pick<typeof fs, 'mkdir' | 'writeFile' | 'rm'>,
    private readonly createId: () => string = randomUUID,
  ) {}

  listingDirectory(listingId: number) {
    return `./public/images/listings/listing-${listingId}`;
  }

  userDirectory(userId: number) {
    return `./public/images/users/user-${userId}`;
  }

  // beforeWrite gets the path before the file exists, so the caller can also
  // clean up a partially written file.
  async writeListingPhoto(
    listingId: number,
    image: Buffer,
    beforeWrite?: (filePath: string) => void,
  ) {
    const directory = this.listingDirectory(listingId);
    const fileName = `${this.createId()}.webp`;
    const filePath = `${directory}/${fileName}`;
    await this.fileSystem.mkdir(directory, { recursive: true });
    beforeWrite?.(filePath);
    await this.fileSystem.writeFile(filePath, image);
    return {
      filePath,
      url: `/images/listings/listing-${listingId}/${fileName}`,
    };
  }

  async writeUserPhoto(
    userId: number,
    image: Buffer,
    fileName = `${this.createId()}.webp`,
    beforeWrite?: (filePath: string) => void,
  ) {
    const directory = this.userDirectory(userId);
    const filePath = `${directory}/${fileName}`;
    beforeWrite?.(filePath);
    await this.fileSystem.mkdir(directory, { recursive: true });
    await this.fileSystem.writeFile(filePath, image);
    return { filePath, url: `/images/users/user-${userId}/${fileName}` };
  }

  // null for a URL that does not point to a file of this listing.
  listingPhotoFilePath(listingId: number, url: string | null) {
    const prefix = `/images/listings/listing-${listingId}/`;
    if (
      !url ||
      !url.startsWith(prefix) ||
      url.includes('..') ||
      url.slice(prefix.length).includes('/')
    ) {
      return null;
    }
    return `./public${url}`;
  }

  // null for a URL that does not point to a WebP file of this user.
  userPhotoFilePath(userId: number, url: string | null | undefined) {
    if (
      !url ||
      !new RegExp(`^/images/users/user-${userId}/[^/]+\\.webp$`).test(url)
    ) {
      return null;
    }
    return `./public${url}`;
  }

  async remove(path: string, recursive = false) {
    await this.fileSystem.rm(path, { recursive, force: true });
  }
}

export = PhotoStorage;
