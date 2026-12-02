import { ConfigService } from '@nestjs/config';
export declare class StorageService {
    private readonly config;
    private client;
    constructor(config: ConfigService);
    private getClient;
    uploadBuffer(bucket: string, path: string, buffer: Buffer, contentType: string): Promise<string>;
    remove(bucket: string, paths: string[]): Promise<void>;
}
