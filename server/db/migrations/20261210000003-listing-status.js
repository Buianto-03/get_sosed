'use strict';

const CHECK_NAME = 'listings_status_check';
const INDEX_NAME = 'listings_status_created_at_id_idx';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.addColumn(
        'Listings',
        'status',
        {
          type: Sequelize.STRING,
          allowNull: false,
          defaultValue: 'active',
        },
        { transaction },
      );
      await queryInterface.addConstraint('Listings', {
        fields: ['status'],
        type: 'check',
        where: { status: ['active', 'archived'] },
        name: CHECK_NAME,
        transaction,
      });
      await queryInterface.addIndex('Listings', ['status', 'createdAt', 'id'], {
        name: INDEX_NAME,
        transaction,
      });
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.removeIndex('Listings', INDEX_NAME, { transaction });
      await queryInterface.removeConstraint('Listings', CHECK_NAME, {
        transaction,
      });
      await queryInterface.removeColumn('Listings', 'status', { transaction });
    });
  },
};
