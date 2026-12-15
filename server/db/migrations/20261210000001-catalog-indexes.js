'use strict';

const INDEXES = [
  ['Chats', ['senderId', 'receiverId', 'id'], 'chats_sender_receiver_id_idx'],
  ['Listings', ['userId'], 'listings_user_id_idx'],
  ['Locations', ['listingId'], 'locations_listing_id_idx'],
  ['Locations', ['city'], 'locations_city_idx'],
  ['ListingPhotos', ['listingId'], 'listing_photos_listing_id_idx'],
  ['ListingTags', ['tagId', 'listingId'], 'listing_tags_tag_id_listing_id_idx'],
];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        'DELETE FROM "Likes" a USING "Likes" b WHERE a."userId" = b."userId" AND a."listingId" = b."listingId" AND a."id" > b."id"',
        { transaction },
      );
      await queryInterface.addConstraint('Likes', {
        fields: ['userId', 'listingId'],
        type: 'unique',
        name: 'likes_user_id_listing_id_unique',
        transaction,
      });
      for (const [table, fields, name] of INDEXES) {
        await queryInterface.addIndex(table, fields, { name, transaction });
      }
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      for (const [table, , name] of [...INDEXES].reverse()) {
        await queryInterface.removeIndex(table, name, { transaction });
      }
      await queryInterface.removeConstraint(
        'Likes',
        'likes_user_id_listing_id_unique',
        { transaction },
      );
    });
  },
};
