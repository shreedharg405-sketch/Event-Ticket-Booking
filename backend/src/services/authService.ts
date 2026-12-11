import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {
  ConflictError,
  UnauthorizedError
} from '../domain/errors';
import type { AuthTokenPayload, PublicUser, User } from '../domain/types';
import type { IUserRepository } from '../repositories/interfaces';
import {
  validateEmail,
  validateNonEmptyString,
  validatePassword
} from '../utils/validators';

export interface AuthResponse {
  token: string;
  user: PublicUser;
}

export class AuthService {
  constructor(
    private readonly userRepository: IUserRepository,
    private readonly jwtSecret: string
  ) {}

  async register(input: {
    name: unknown;
    email: unknown;
    password: unknown;
  }): Promise<AuthResponse> {
    const name = validateNonEmptyString(input.name, 'name');
    const email = validateEmail(input.email);
    const password = validatePassword(input.password);

    const existing = this.userRepository.findByEmail(email);
    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = this.userRepository.create({
      name,
      email,
      passwordHash,
      role: 'user'
    });

    return this.buildAuthResponse(user);
  }

  async login(input: { email: unknown; password: unknown }): Promise<AuthResponse> {
    const email = validateEmail(input.email);
    const password = validateNonEmptyString(input.password, 'password');

    const user = this.userRepository.findByEmail(email);
    if (!user) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const matches = await bcrypt.compare(password, user.passwordHash);
    if (!matches) {
      throw new UnauthorizedError('Invalid email or password');
    }

    return this.buildAuthResponse(user);
  }

  verifyToken(token: string): AuthTokenPayload {
    try {
      const decoded = jwt.verify(token, this.jwtSecret) as AuthTokenPayload;
      if (!decoded || typeof decoded.userId !== 'number') {
        throw new UnauthorizedError('Invalid authentication token');
      }
      return decoded;
    } catch {
      throw new UnauthorizedError('Invalid or expired authentication token');
    }
  }

  private buildAuthResponse(user: User): AuthResponse {
    const payload: AuthTokenPayload = {
      userId: user.id,
      email: user.email,
      role: user.role
    };
    const token = jwt.sign(payload, this.jwtSecret, { expiresIn: '24h' });

    return {
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt
      }
    };
  }
}

