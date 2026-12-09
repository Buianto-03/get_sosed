import type { Transaction } from 'sequelize';

import db = require('../../db/models');

const { User, UserProfile, Role } = db;

const ownProfileAttributes = [
  'about',
  'city',
  'intent',
  'habits',
  'age',
  'gender',
  'photo',
  'phoneNumber',
] as const;

type OwnProfileField = (typeof ownProfileAttributes)[number];

interface OwnUserSource {
  id: number;
  name: string | null;
  email: string | null;
  roleId: number | null;
  emailVerifiedAt?: Date | string | null;
  Role?: { name?: string | null } | null;
  UserProfile?: Partial<Record<OwnProfileField, unknown>> | null;
}

interface OwnUserDto {
  id: number;
  name: string | null;
  email: string | null;
  roleId: number | null;
  role: 'Admin' | 'User';
  emailVerifiedAt: string | null;
  UserProfile: Record<OwnProfileField, unknown> | null;
}

function toIsoDate(value: Date | string | null | undefined) {
  if (value === null || value === undefined) {
    return null;
  }
  return new Date(value).toISOString();
}

// Builds the only user shape that may contain the owner's email and phone number.
class OwnUserService {
  constructor(
    private readonly user: typeof db.User,
    private readonly userProfile: typeof db.UserProfile,
    private readonly role: typeof db.Role,
  ) {}

  queryOptions() {
    return {
      attributes: ['id', 'name', 'email', 'roleId', 'emailVerifiedAt'],
      include: [
        { model: this.userProfile, attributes: [...ownProfileAttributes] },
        { model: this.role, attributes: ['name'] },
      ],
    };
  }

  toOwnUser(source: OwnUserSource): OwnUserDto {
    const profile = source.UserProfile;
    return {
      id: source.id,
      name: source.name ?? null,
      email: source.email ?? null,
      roleId: source.roleId ?? null,
      role: source.Role?.name === 'Admin' ? 'Admin' : 'User',
      emailVerifiedAt: toIsoDate(source.emailVerifiedAt),
      UserProfile: profile
        ? (Object.fromEntries(
            ownProfileAttributes.map((field) => [field, profile[field] ?? null]),
          ) as Record<OwnProfileField, unknown>)
        : null,
    };
  }

  async findOwnUser(id: number, transaction?: Transaction) {
    const found = await this.user.findByPk(id, {
      ...this.queryOptions(),
      transaction,
    });
    if (!found) {
      return null;
    }
    return this.toOwnUser(found.get({ plain: true }) as OwnUserSource);
  }

  async isEmailVerified(id: number) {
    const found = await this.user.findByPk(id, {
      attributes: ['id', 'emailVerifiedAt'],
    });
    return Boolean(found?.emailVerifiedAt);
  }
}

export = new OwnUserService(User, UserProfile, Role);
