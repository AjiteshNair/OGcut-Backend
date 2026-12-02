import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

/**
 * Thin wrapper around Supabase Storage. The client is created lazily on first
 * use rather than in the constructor — a missing SUPABASE_* env var should
 * make an upload fail with a clear message, not stop the whole API from
 * booting (this service is instantiated at startup once it's registered).
 */
@Injectable()
export class StorageService {
  private client: SupabaseClient | null = null;

  constructor(private readonly config: ConfigService) {}

  private getClient(): SupabaseClient {
    if (this.client) return this.client;

    const url = this.config.get<string>('SUPABASE_URL');
    const key =
      this.config.get<string>('SUPABASE_SERVICE_ROLE_KEY') || this.config.get<string>('SUPABASE_KEY');

    if (!url || !key) {
      throw new InternalServerErrorException(
        'Image storage is not configured (set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY)',
      );
    }

    this.client = createClient(url, key);
    return this.client;
  }

  /** Uploads a file and returns its public URL. */
  async uploadBuffer(bucket: string, path: string, buffer: Buffer, contentType: string): Promise<string> {
    const client = this.getClient();

    const { error } = await client.storage.from(bucket).upload(path, buffer, {
      contentType,
      upsert: false,
    });

    if (error) {
      throw new InternalServerErrorException(`Image upload failed: ${error.message}`);
    }

    return client.storage.from(bucket).getPublicUrl(path).data.publicUrl;
  }

  /** Best-effort cleanup — used to avoid leaving orphaned files behind when a later step fails. */
  async remove(bucket: string, paths: string[]): Promise<void> {
    if (paths.length === 0) return;
    try {
      await this.getClient().storage.from(bucket).remove(paths);
    } catch {
      // Cleanup failing must never mask the original error.
    }
  }
}
