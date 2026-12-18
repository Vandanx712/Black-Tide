import { Router } from "express";
import { createUser, getMyProfile, login, selectOrBuyShip, upgradeShipPart } from "../controllers/user.controller";
import { requireAuth } from "../middleware/auth.middleware";

const userRouter = Router()

userRouter.route("/register").post(createUser)
userRouter.route("/login").post(login)

userRouter.route('/').get(requireAuth, getMyProfile)
userRouter.route('/profile/upgrade').post(requireAuth,upgradeShipPart)
userRouter.route('/profile/ship').post(requireAuth,selectOrBuyShip)

export default userRouter