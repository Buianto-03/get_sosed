import db = require('../../db/models');
import AppError = require('../utils/appError');
import OwnUserService = require('./ownUserService');
import PasswordService = require('./passwordService');

interface LoginInput {
  email?: unknown;
  password?: unknown;
}

function invalidCredentials() {
  return new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
}

class LoginService {
  constructor(
    private readonly user: typeof db.User,
    private readonly ownUserService: OwnUserService,
    private readonly passwordService: Pick<PasswordService, 'verifyPassword'>,
  ) {}

  async login(body: LoginInput | null | undefined) {
    const { email, password } = body || {};
    if (
      typeof email !== 'string' ||
      !email ||
      typeof password !== 'string' ||
      !password
    ) {
      throw invalidCredentials();
    }
    const options = this.ownUserService.queryOptions();
    const targetUser = await this.user.findOne({
      ...options,
      where: { email: email.trim().toLowerCase() },
      attributes: [...options.attributes, 'hashpass', 'tokenVersion'],
    });
    if (!targetUser) {
      throw invalidCredentials();
    }
    if (targetUser.hashpass === null) {
      throw new Error('User password hash is missing');
    }
    if (
      !(await this.passwordService.verifyPassword(
        password,
        targetUser.hashpass,
      ))
    ) {
      throw invalidCredentials();
    }
    // The version loaded together with the hash is the one the session must
    // carry: a password reset committed during the bcrypt compare has already
    // bumped the database version and must not be outlived by this login.
    return {
      user: this.ownUserService.toOwnUser(targetUser.get({ plain: true })),
      tokenVersion: targetUser.tokenVersion,
    };
  }
}

export = LoginService;
