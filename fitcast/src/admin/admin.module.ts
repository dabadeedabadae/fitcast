import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminController } from './admin.controller';
import { AdminGuard } from './admin.guard';
import { ReportsModule } from '../reports/reports.module';

@Module({ imports: [AuthModule, ReportsModule], controllers: [AdminController], providers: [AdminGuard] })
export class AdminModule {}
