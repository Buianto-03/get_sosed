import {
  Model,
  type Sequelize,
  type InferAttributes,
  type InferCreationAttributes,
  type CreationOptional,
  type NonAttribute,
} from 'sequelize';
import type createUserProfile = require('./userprofile');
import type createRole = require('./role');
import type db = require('./index');
import commonAttributes = require('./commonAttributes');
const createUser = (
  sequelize: Sequelize,
  DataTypes: typeof import('sequelize').DataTypes,
) => {
  class User extends Model<
    InferAttributes<User>,
    InferCreationAttributes<User>
  > {
    declare id: CreationOptional<number>;
    declare name: string | null;
    declare email: string | null;
    declare hashpass: string | null;
    declare roleId: number | null;
    declare emailVerifiedAt: CreationOptional<Date | null>;
    declare consentAt: CreationOptional<Date | null>;
    declare tokenVersion: CreationOptional<number>;
    declare createdAt: CreationOptional<Date>;
    declare updatedAt: CreationOptional<Date>;
    declare UserProfile?: NonAttribute<
      InstanceType<ReturnType<typeof createUserProfile>> | null
    >;
    declare Role?: NonAttribute<
      InstanceType<ReturnType<typeof createRole>> | null
    >;

    static associate({
      Role,
      UserProfile,
      Like,
      Listing,
      Chat,
      UserPhoto,
      EmailToken,
    }: Pick<
      typeof db,
      | 'Role'
      | 'UserProfile'
      | 'Like'
      | 'Listing'
      | 'Chat'
      | 'UserPhoto'
      | 'EmailToken'
    >) {
      this.belongsTo(Role, { foreignKey: 'roleId' });
      this.hasOne(UserProfile, { foreignKey: 'userId' });
      this.hasMany(Like, { foreignKey: 'userId' });
      this.hasMany(Listing, { foreignKey: 'userId' });
      this.hasMany(Chat, { foreignKey: 'senderId', as: 'sentChats' });
      this.hasMany(Chat, { foreignKey: 'receiverId', as: 'receivedChats' });
      this.hasMany(UserPhoto, { foreignKey: 'userId' });
      this.hasMany(EmailToken, { foreignKey: 'userId' });
    }
  }
  User.init(
    {
      ...commonAttributes(),
      name: DataTypes.STRING,
      email: DataTypes.STRING,
      hashpass: DataTypes.STRING,
      roleId: DataTypes.INTEGER,
      emailVerifiedAt: { type: DataTypes.DATE, allowNull: true },
      consentAt: { type: DataTypes.DATE, allowNull: true },
      tokenVersion: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
    },
    {
      sequelize,
      modelName: 'User',
    },
  );
  return User;
};

export = createUser;
