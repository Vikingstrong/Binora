import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
@Injectable()
export class LocalPhotoStorage {
  private readonly directory: string;
  constructor(@Inject(ConfigService) config: ConfigService) {
    const configured = config.get<string>('MEDIA_STORAGE_DIR');
    if (
      config.get('NODE_ENV') === 'production' &&
      (!configured || !isAbsolute(configured))
    )
      throw new Error(
        'Production requires absolute MEDIA_STORAGE_DIR on a persistent volume',
      );
    this.directory = resolve(configured ?? 'uploads/property-photos');
  }
  private path(key: string) {
    if (!/^[0-9a-f-]{36}\.webp$/.test(key))
      throw new Error('Invalid media storage key');
    return resolve(this.directory, key);
  }
  async put(key: string, data: Buffer) {
    try {
      await mkdir(this.directory, { recursive: true });
      await writeFile(this.path(key), data, { flag: 'wx', mode: 0o600 });
    } catch {
      throw new ServiceUnavailableException();
    }
  }
  async get(key: string) {
    try {
      return await readFile(this.path(key));
    } catch {
      throw new ServiceUnavailableException();
    }
  }
  async remove(key: string) {
    try {
      await unlink(this.path(key));
    } catch (e) {
      if (!(e && typeof e === 'object' && 'code' in e && e.code === 'ENOENT'))
        throw new ServiceUnavailableException();
    }
  }
}
