import {
  Model,
  type Sequelize,
  type InferAttributes,
  type InferCreationAttributes,
  type CreationOptional,
} from 'sequelize';
import type db = require('./index');
import commonAttributes = require('./commonAttributes');

type EmailTokenPurpose = 'verify' | 'reset';

const createEmailToken = (
  sequelize: Sequelize,
  DataTypes: typeof import('sequelize').DataTypes,
) => {
  class EmailToken extends Model<
    InferAttributes<EmailToken>,
    InferCreationAttributes<EmailToken>
  > {
    declare id: CreationOptional<number>;
    declare userId: number;
    declare purpose: EmailTokenPurpose;
    declare tokenHash: string;
    declare expiresAt: Date;
    declare usedAt: CreationOptional<Date | null>;
    declare createdAt: CreationOptional<Date>;
    declare updatedAt: CreationOptional<Date>;

    static associate({ User }: Pick<typeof db, 'User'>) {
      this.belongsTo(User, { foreignKey: 'userId', onDelete: 'CASCADE' });
    }
  }
  EmailToken.init(
    {
      ...commonAttributes(),
      userId: { type: DataTypes.INTEGER, allowNull: false },
      purpose: {
        type: DataTypes.STRING(16),
        allowNull: false,
        validate: { isIn: [['verify', 'reset']] },
      },
      tokenHash: { type: DataTypes.STRING(64), allowNull: false, unique: true },
      expiresAt: { type: DataTypes.DATE, allowNull: false },
      usedAt: { type: DataTypes.DATE, allowNull: true },
    },
    {
      sequelize,
      modelName: 'EmailToken',
    },
  );
  return EmailToken;
};

export = createEmailToken;
