import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {
  ConflictError,
  NotFoundError,
  UnauthorizedError,
  ValidationError
} from '../domain/errors';
import type { AuthTokenPayload, PublicUser, User } from '../domain/types';
import type {
  IPasswordResetRepository,
  IUserRepository
} from '../repositories/interfaces';
import type { EmailService, ResetCodeDeliveryResult } from './emailService';
import { safeHexEqual } from './paymentService';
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
    private readonly jwtSecret: string,
    private readonly passwordResetRepository?: IPasswordResetRepository,
    private readonly emailService?: EmailService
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

  async requestPasswordReset(emailInput: unknown): Promise<{
    message: string;
    deliveryMode?: ResetCodeDeliveryResult['deliveryMode'];
    devCode?: string;
  }> {
    const email = validateEmail(emailInput);
    const genericMessage =
      'If an account exists for this email, a 6-digit verification code has been sent.';

    const user = this.userRepository.findByEmail(email);
    if (!user || !this.passwordResetRepository || !this.emailService) {
      return { message: genericMessage };
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const codeHash = crypto.createHash('sha256').update(code).digest('hex');
    const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();

    this.passwordResetRepository.invalidateUnusedForUser(user.id);
    this.passwordResetRepository.create({
      userId: user.id,
      email: user.email,
      codeHash,
      expiresAt
    });

    const delivery = await this.emailService.sendPasswordResetCode(
      user.email,
      user.name,
      code
    );

    return {
      message: genericMessage,
      deliveryMode: delivery.deliveryMode,
      ...(delivery.devCode ? { devCode: delivery.devCode } : {})
    };
  }

  async resetPasswordWithCode(input: {
    email: unknown;
    code: unknown;
    newPassword: unknown;
  }): Promise<{ message: string }> {
    const email = validateEmail(input.email);
    const rawCode = validateNonEmptyString(input.code, 'code');
    const newPassword = validatePassword(input.newPassword);

    if (!/^\d{6}$/.test(rawCode)) {
      throw new ValidationError('Verification code must be a 6-digit number');
    }

    if (!this.passwordResetRepository || !this.userRepository.updatePasswordHash) {
      throw new ValidationError('Password reset service is not configured');
    }

    const record = this.passwordResetRepository.findLatestActiveByEmail(email);
    if (!record || record.usedAt !== null) {
      throw new ValidationError('Invalid or expired verification code');
    }

    if (Date.now() > Date.parse(record.expiresAt)) {
      this.passwordResetRepository.markUsed(record.id);
      throw new ValidationError('Verification code has expired; please request a new one');
    }

    if (record.attempts >= 5) {
      this.passwordResetRepository.markUsed(record.id);
      throw new ValidationError('Too many failed attempts; please request a new code');
    }

    const providedHash = crypto.createHash('sha256').update(rawCode).digest('hex');
    if (!safeHexEqual(providedHash, record.codeHash)) {
      this.passwordResetRepository.incrementAttempts(record.id);
      throw new ValidationError('Invalid or expired verification code');
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    this.userRepository.updatePasswordHash(record.userId, passwordHash);
    this.passwordResetRepository.markUsed(record.id);

    return {
      message: 'Password reset successful. You can now sign in with your new password.'
    };
  }

  async createValidatorUser(input: {
    name: unknown;
    email: unknown;
    password: unknown;
  }): Promise<PublicUser> {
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
      role: 'validator'
    });

    return this.toPublicUser(user);
  }

  listValidators(): PublicUser[] {
    const users = this.userRepository.findByRole?.('validator') ?? [];
    return users.map((u) => this.toPublicUser(u));
  }

  deleteValidator(validatorId: number): void {
    const user = this.userRepository.findById(validatorId);
    if (!user) {
      throw new NotFoundError('Validator user not found');
    }
    if (user.role !== 'validator') {
      throw new ValidationError('Only validator accounts can be removed here');
    }
    this.userRepository.deleteById?.(validatorId);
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

  private toPublicUser(user: User): PublicUser {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt
    };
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
      user: this.toPublicUser(user)
    };
  }
}

