import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@rallvo/database';

// Connects lazily on first query, so the API (and its no-database tests) boot without a database.
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
