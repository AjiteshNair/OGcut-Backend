"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.StorageService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const supabase_js_1 = require("@supabase/supabase-js");
let StorageService = class StorageService {
    config;
    client = null;
    constructor(config) {
        this.config = config;
    }
    getClient() {
        if (this.client)
            return this.client;
        const url = this.config.get('SUPABASE_URL');
        const key = this.config.get('SUPABASE_SERVICE_ROLE_KEY') || this.config.get('SUPABASE_KEY');
        if (!url || !key) {
            throw new common_1.InternalServerErrorException('Image storage is not configured (set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY)');
        }
        this.client = (0, supabase_js_1.createClient)(url, key);
        return this.client;
    }
    async uploadBuffer(bucket, path, buffer, contentType) {
        const client = this.getClient();
        const { error } = await client.storage.from(bucket).upload(path, buffer, {
            contentType,
            upsert: false,
        });
        if (error) {
            throw new common_1.InternalServerErrorException(`Image upload failed: ${error.message}`);
        }
        return client.storage.from(bucket).getPublicUrl(path).data.publicUrl;
    }
    async remove(bucket, paths) {
        if (paths.length === 0)
            return;
        try {
            await this.getClient().storage.from(bucket).remove(paths);
        }
        catch {
        }
    }
};
exports.StorageService = StorageService;
exports.StorageService = StorageService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], StorageService);
//# sourceMappingURL=storage.service.js.map