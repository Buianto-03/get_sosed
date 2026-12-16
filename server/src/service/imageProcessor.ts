import sharp = require('sharp');

class ImageProcessor {
  constructor(private readonly sharpModule: typeof sharp) {}

  // Decoding errors are not caught: every caller reports its own AppError.
  toWebp(buffer: Buffer) {
    return this.sharpModule(buffer).webp().toBuffer();
  }
}

export = ImageProcessor;
