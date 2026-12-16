import bcrypt = require('bcrypt');
import crypto = require('crypto');
import fs = require('fs/promises');
import nodemailer = require('nodemailer');
import sharp = require('sharp');

import db = require('../db/models');
import type { AppConfig } from './types/config';
import createTokenGenerator = require('./utils/generateTokens');
import ListingRepository = require('./repositories/listingRepository');

import AccountService = require('./service/accountService');
import ChatService = require('./service/chatService');
import EmailAuthService = require('./service/emailAuthService');
import EmailTokenService = require('./service/emailTokenService');
import HealthService = require('./service/healthService');
import ImageProcessor = require('./service/imageProcessor');
import ListingPhotoService = require('./service/listingPhotoService');
import PhotoStorage = require('./service/photoStorage');
import LikeService = require('./service/likeService');
import ListingAccessPolicy = require('./service/listingAccessPolicy');
import ListingManagementService = require('./service/listingManagementService');
import ListingService = require('./service/listingService');
import LoginService = require('./service/loginService');
import MailService = require('./service/mailService');
import OwnUserService = require('./service/ownUserService');
import PasswordService = require('./service/passwordService');
import ProfileService = require('./service/profileService');
import PublishListingService = require('./service/publishListingService');
import RoleService = require('./service/roleService');
import SessionService = require('./service/sessionService');
import SignupService = require('./service/signupService');
import UserService = require('./service/userService');

import AccountController = require('./controllers/accountController');
import AuthController = require('./controllers/authController');
import HealthController = require('./controllers/healthController');
import LikeController = require('./controllers/likeController');
import ListingController = require('./controllers/listingController');
import SessionController = require('./controllers/sessionController');
import UserController = require('./controllers/userController');

import createVerifyAccessToken = require('./middlewares/verifyAccessToken');
import createVerifyRefreshToken = require('./middlewares/verifyRefreshToken');
import createRequireVerifiedEmail = require('./middlewares/requireVerifiedEmail');
import createRateLimiters = require('./middlewares/rateLimit');

import createAuthRouter = require('./router/authRouter');
import createHealthRouter = require('./router/healthRouter');
import createLikeRouter = require('./router/likeRouter');
import createListingRouter = require('./router/listingRouter');
import createTokensRouter = require('./router/tokensRouter');
import createUserRouter = require('./router/userRouter');

import createWsServer = require('./ws/wsServer');
import createChatConnections = require('./ws/connection');
import createUpgradeHandler = require('./ws/upgrade');
import createApp = require('./app');

// Composition root: the only place that creates service, controller,
// middleware, router and WebSocket instances. Modules export classes and
// factories; dependencies are passed through constructors.
function createContainer(config: AppConfig) {
  const {
    sequelize,
    User,
    UserProfile,
    UserPhoto,
    Role,
    EmailToken,
    Listing,
    ListingPhoto,
    ListingTags,
    Location,
    Tags,
    Like,
    Chat,
  } = db;

  const tokenGenerator = createTokenGenerator({
    accessTokenSecret: config.accessTokenSecret,
    refreshTokenSecret: config.refreshTokenSecret,
  });

  // Services
  const ownUserService = new OwnUserService(User, UserProfile, Role);
  const sessionService = new SessionService(
    User,
    ownUserService,
    tokenGenerator,
  );
  const passwordService = new PasswordService(User, bcrypt, sessionService);
  const emailTokenService = new EmailTokenService(EmailToken, crypto);
  // MailService reads SMTP_* and PUBLIC_URL lazily from the environment.
  const mailService = new MailService(
    (options) => nodemailer.createTransport(options),
    process.env,
  );
  const emailAuthService = new EmailAuthService(
    sequelize,
    User,
    emailTokenService,
    mailService,
    passwordService,
  );
  const imageProcessor = new ImageProcessor(sharp);
  const photoStorage = new PhotoStorage(fs);
  const listingPhotoService = new ListingPhotoService(
    ListingPhoto,
    photoStorage,
    imageProcessor,
  );
  const signupService = new SignupService(
    sequelize,
    User,
    UserProfile,
    ownUserService,
    passwordService,
    emailAuthService,
    imageProcessor,
    photoStorage,
  );
  const loginService = new LoginService(User, ownUserService);
  const accountService = new AccountService(
    sequelize,
    User,
    UserProfile,
    UserPhoto,
    Listing,
    ListingPhoto,
    ListingTags,
    Location,
    Like,
    Chat,
    EmailToken,
    ownUserService,
    passwordService,
    sessionService,
    photoStorage,
  );
  const profileService = new ProfileService(
    sequelize,
    User,
    UserProfile,
    ownUserService,
    imageProcessor,
    photoStorage,
  );
  const userService = new UserService(User, UserProfile, Chat);
  const likeService = new LikeService(Like, User, UserProfile, Listing);
  const listingRepository = new ListingRepository(
    Listing,
    Location,
    Tags,
    User,
    Like,
    ListingPhoto,
  );
  const listingService = new ListingService(listingRepository);
  const publishListingService = new PublishListingService(
    sequelize,
    Listing,
    Location,
    Tags,
    ListingTags,
    listingPhotoService,
    photoStorage,
    listingRepository,
  );
  const roleService = new RoleService(User, Role);
  const listingAccessPolicy = new ListingAccessPolicy(
    roleService,
    ownUserService,
  );
  const listingManagementService = new ListingManagementService(
    sequelize,
    Listing,
    Location,
    ListingTags,
    ListingPhoto,
    Like,
    publishListingService,
    listingPhotoService,
    photoStorage,
    listingAccessPolicy,
  );
  const chatService = new ChatService(Chat, User, UserProfile);
  const healthService = new HealthService(sequelize);

  // Controllers
  const accountController = new AccountController(
    accountService,
    sessionService,
  );
  const authController = new AuthController(
    signupService,
    loginService,
    emailAuthService,
    sessionService,
  );
  const healthController = new HealthController(healthService);
  const likeController = new LikeController(likeService);
  const listingController = new ListingController(
    listingService,
    publishListingService,
    listingManagementService,
  );
  const sessionController = new SessionController(sessionService);
  const userController = new UserController(userService, profileService);

  // Middlewares
  const verifyAccessToken = createVerifyAccessToken(config.accessTokenSecret);
  const verifyRefreshToken = createVerifyRefreshToken(
    config.refreshTokenSecret,
  );
  const requireVerifiedEmail = createRequireVerifiedEmail(ownUserService);
  // Called once: every call creates new in-memory rate limit stores.
  const rateLimiters = createRateLimiters();

  // Routers
  const routers = {
    health: createHealthRouter({ healthController }),
    listings: createListingRouter({
      listingController,
      verifyAccessToken,
      requireVerifiedEmail,
    }),
    users: createUserRouter({
      userController,
      accountController,
      verifyAccessToken,
      rateLimiters,
    }),
    tokens: createTokensRouter({
      sessionController,
      verifyRefreshToken,
      rateLimiters,
    }),
    auth: createAuthRouter({ authController, verifyAccessToken, rateLimiters }),
    likes: createLikeRouter({ likeController, verifyAccessToken }),
  };

  // WebSocket
  const wsServer = createWsServer();
  const chatConnections = createChatConnections({
    chatService,
    ownUserService,
  });
  const upgrade = createUpgradeHandler({
    wsServer,
    sessionService,
    refreshTokenSecret: config.refreshTokenSecret,
    publicUrl: config.publicUrl,
  });
  // Password changes, resets and account deletion close older chat sockets.
  sessionService.onSessionsRevoked(chatConnections.closeUserConnections);

  const server = createApp({
    config,
    routers,
    upgrade,
    wsServer,
    chatConnections,
  });

  return { server, wsServer, chatConnections, sequelize };
}

export = createContainer;
