'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const [duplicates] = await queryInterface.sequelize.query(
        `SELECT array_agg("id" ORDER BY "id") AS "ids"
           FROM "Users"
          WHERE "email" IS NOT NULL
          GROUP BY lower("email")
         HAVING count(*) > 1`,
        { transaction },
      );
      if (duplicates.length > 0) {
        const groups = duplicates
          .map(({ ids }) => `[${ids.join(', ')}]`)
          .join('; ');
        throw new Error(
          'Cannot lowercase "Users"."email": case-insensitive duplicate ' +
            `emails found for user ids ${groups}. Resolve them manually and rerun the migration.`,
        );
      }

      await queryInterface.addColumn(
        'Users',
        'emailVerifiedAt',
        { type: Sequelize.DATE, allowNull: true },
        { transaction },
      );
      await queryInterface.sequelize.query(
        'UPDATE "Users" SET "emailVerifiedAt" = "createdAt"',
        { transaction },
      );
      await queryInterface.addColumn(
        'Users',
        'consentAt',
        { type: Sequelize.DATE, allowNull: true },
        { transaction },
      );
      await queryInterface.sequelize.query(
        `UPDATE "Users" SET "email" = lower("email")
          WHERE "email" IS NOT NULL AND "email" <> lower("email")`,
        { transaction },
      );

      await queryInterface.createTable(
        'EmailTokens',
        {
          id: {
            allowNull: false,
            autoIncrement: true,
            primaryKey: true,
            type: Sequelize.INTEGER,
          },
          userId: {
            allowNull: false,
            type: Sequelize.INTEGER,
            references: { model: 'Users', key: 'id' },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE',
          },
          purpose: {
            allowNull: false,
            type: Sequelize.STRING(16),
          },
          tokenHash: {
            allowNull: false,
            unique: true,
            type: Sequelize.STRING(64),
          },
          expiresAt: {
            allowNull: false,
            type: Sequelize.DATE,
          },
          usedAt: {
            allowNull: true,
            type: Sequelize.DATE,
          },
          createdAt: {
            allowNull: false,
            type: Sequelize.DATE,
          },
          updatedAt: {
            allowNull: false,
            type: Sequelize.DATE,
          },
        },
        { transaction },
      );
      await queryInterface.addConstraint('EmailTokens', {
        fields: ['purpose'],
        type: 'check',
        where: { purpose: ['verify', 'reset'] },
        name: 'email_tokens_purpose_check',
        transaction,
      });
      await queryInterface.addIndex('EmailTokens', ['userId', 'purpose'], {
        name: 'email_tokens_user_id_purpose',
        transaction,
      });
    });
  },

  async down(queryInterface) {
    // Lowercased emails are not restored: the original casing is not kept.
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.dropTable('EmailTokens', { transaction });
      await queryInterface.removeColumn('Users', 'consentAt', { transaction });
      await queryInterface.removeColumn('Users', 'emailVerifiedAt', {
        transaction,
      });
    });
  },
};
