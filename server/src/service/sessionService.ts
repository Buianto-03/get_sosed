import db = require('../../db/models');
import AppError = require('../utils/appError');
import generateTokensFunction = require('../utils/generateTokens');
import ownUserServiceInstance = require('./ownUserService');

const { User } = db;

interface SessionUser {
  id: number;
  name: string | null;
}

// `tokenVersion` is the new current version, or null when the user no
// longer exists; sessions issued with an older version must end.
type SessionsRevokedListener = (
  userId: number,
  tokenVersion: number | null,
) => void;

const sessionRevoked = () =>
  new AppError(401, 'SESSION_REVOKED', 'Session is no longer valid');

const isTokenVersion = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

// Issues and validates sessions. Every access/refresh token pair is signed in
// createSession so all entry points share the `{user:{id,name}, ver}` payload.
class SessionService {
  private readonly revocationListeners = new Set<SessionsRevokedListener>();

  constructor(
    private readonly user: typeof db.User,
    private readonly ownUserService: typeof ownUserServiceInstance,
    private readonly generateTokens: typeof generateTokensFunction,
  ) {}

  createSession(user: SessionUser, tokenVersion: number) {
    return this.generateTokens({
      user: { id: user.id, name: user.name },
      ver: tokenVersion,
    });
  }

  async findTokenVersion(userId: number) {
    const found = await this.user.findByPk(userId, {
      attributes: ['id', 'tokenVersion'],
    });
    return found ? found.tokenVersion : null;
  }

  // Login passes the version loaded with the verified password hash. Signup
  // omits it and the version of the just-created user is looked up.
  async startSession<T extends SessionUser>(user: T, knownVersion?: number) {
    const tokenVersion = knownVersion ?? (await this.findTokenVersion(user.id));
    if (tokenVersion === null) {
      throw new Error('Session user not found');
    }
    return { ...this.createSession(user, tokenVersion), user };
  }

  async refreshSession(userId: number, tokenVersion: unknown) {
    if (!isTokenVersion(tokenVersion)) {
      throw sessionRevoked();
    }
    const options = this.ownUserService.queryOptions();
    const found = await this.user.findByPk(userId, {
      ...options,
      attributes: [...options.attributes, 'tokenVersion'],
    });
    if (!found || found.tokenVersion !== tokenVersion) {
      throw sessionRevoked();
    }
    const user = this.ownUserService.toOwnUser(found.get({ plain: true }));
    return { ...this.createSession(user, found.tokenVersion), user };
  }

  async isSessionCurrent(userId: number, tokenVersion: unknown) {
    if (!isTokenVersion(tokenVersion)) {
      return false;
    }
    return (await this.findTokenVersion(userId)) === tokenVersion;
  }

  onSessionsRevoked(listener: SessionsRevokedListener) {
    this.revocationListeners.add(listener);
    return () => {
      this.revocationListeners.delete(listener);
    };
  }

  // Called after the revoking transaction commits.
  notifySessionsRevoked(userId: number, tokenVersion: number | null) {
    for (const listener of this.revocationListeners) {
      try {
        listener(userId, tokenVersion);
      } catch (error) {
        console.error('Cannot end revoked sessions:', error);
      }
    }
  }
}

export = new SessionService(User, ownUserServiceInstance, generateTokensFunction);
