'use strict';

// Foreign keys that must cascade when a user (and their listings) is deleted.
// `previousOnDelete` restores the action the original migrations created.
const foreignKeys = [
  { table: 'Chats', column: 'senderId', target: 'Users', previousOnDelete: 'NO ACTION' },
  { table: 'Chats', column: 'receiverId', target: 'Users', previousOnDelete: 'NO ACTION' },
  { table: 'Listings', column: 'userId', target: 'Users', previousOnDelete: 'NO ACTION' },
  { table: 'UserProfiles', column: 'userId', target: 'Users', previousOnDelete: 'NO ACTION' },
  { table: 'Likes', column: 'userId', target: 'Users', previousOnDelete: 'CASCADE' },
  { table: 'Likes', column: 'listingId', target: 'Listings', previousOnDelete: 'CASCADE' },
  { table: 'ListingPhotos', column: 'listingId', target: 'Listings', previousOnDelete: 'NO ACTION' },
  { table: 'Locations', column: 'listingId', target: 'Listings', previousOnDelete: 'CASCADE' },
  { table: 'ListingTags', column: 'listingId', target: 'Listings', previousOnDelete: 'CASCADE' },
];

const referentialActions = {
  a: 'NO ACTION',
  r: 'RESTRICT',
  c: 'CASCADE',
  n: 'SET NULL',
  d: 'SET DEFAULT',
};

const quote = (identifier) => `"${identifier.replace(/"/g, '""')}"`;

// Constraint names differ between databases created by sequelize-cli and by
// hand, so they are looked up instead of assumed.
async function findForeignKeys(queryInterface, { table, column, target }, transaction) {
  const [rows] = await queryInterface.sequelize.query(
    `SELECT con.conname AS "name", con.confupdtype AS "onUpdate"
       FROM pg_constraint con
       JOIN pg_class rel ON rel.oid = con.conrelid
       JOIN pg_namespace ns ON ns.oid = rel.relnamespace
       JOIN pg_class ref ON ref.oid = con.confrelid
       JOIN pg_attribute att
         ON att.attrelid = con.conrelid AND att.attnum = con.conkey[1]
      WHERE con.contype = 'f'
        AND ns.nspname = current_schema()
        AND rel.relname = :table
        AND ref.relname = :target
        AND att.attname = :column
        AND array_length(con.conkey, 1) = 1
      ORDER BY con.conname`,
    { replacements: { table, column, target }, transaction },
  );
  return rows;
}

async function replaceForeignKey(queryInterface, foreignKey, onDelete, transaction) {
  const { table, column, target } = foreignKey;
  const existing = await findForeignKeys(queryInterface, foreignKey, transaction);
  for (const { name } of existing) {
    await queryInterface.sequelize.query(
      `ALTER TABLE ${quote(table)} DROP CONSTRAINT ${quote(name)}`,
      { transaction },
    );
  }
  const name = existing[0]?.name ?? `${table}_${column}_fkey`;
  const onUpdate = referentialActions[existing[0]?.onUpdate] ?? 'NO ACTION';
  await queryInterface.sequelize.query(
    `ALTER TABLE ${quote(table)}
       ADD CONSTRAINT ${quote(name)} FOREIGN KEY (${quote(column)})
       REFERENCES ${quote(target)} ("id")
       ON DELETE ${onDelete} ON UPDATE ${onUpdate}`,
    { transaction },
  );
}

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.addColumn(
        'Users',
        'tokenVersion',
        { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
        { transaction },
      );
      for (const foreignKey of foreignKeys) {
        await replaceForeignKey(queryInterface, foreignKey, 'CASCADE', transaction);
      }
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      for (const foreignKey of foreignKeys) {
        await replaceForeignKey(
          queryInterface,
          foreignKey,
          foreignKey.previousOnDelete,
          transaction,
        );
      }
      await queryInterface.removeColumn('Users', 'tokenVersion', { transaction });
    });
  },
};
