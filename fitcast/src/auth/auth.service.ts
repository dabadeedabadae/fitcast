import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { bodyShapeJson } from '../users/body-shape';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

const SALT_ROUNDS = 10;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  private toPublicUser(user: { id: string; email: string; createdAt: Date; isAdmin: boolean }) {
    return { id: user.id, email: user.email, createdAt: user.createdAt, isAdmin: user.isAdmin };
  }

  private signToken(userId: string, email: string, sessionVersion: number) {
    return this.jwtService.sign({ sub: userId, email, sessionVersion });
  }

  async register(dto: RegisterDto) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) {
      throw new ConflictException('Email is already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, SALT_ROUNDS);
    const user = await this.prisma.user.create({
      data: {
        email: dto.email, passwordHash, name: dto.name ?? null, city: dto.city ?? null,
        sex: dto.sex, bodyShape: bodyShapeJson(dto.bodyShape),
      },
    });

    return {
      accessToken: this.signToken(user.id, user.email, user.sessionVersion),
      user: this.toPublicUser(user),
    };
  }

  async emailAvailable(email: string) {
    const taken = await this.prisma.user.count({ where: { email } });
    return { available: taken === 0 };
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const passwordMatches = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordMatches) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return {
      accessToken: this.signToken(user.id, user.email, user.sessionVersion),
      user: this.toPublicUser(user),
    };
  }
}
