import { Router } from "express";
import { createUser, login } from "../controllers/user.controller";

const userRouter = Router()

userRouter.route("/register").post(createUser)
userRouter.route("/login").post(login)

export default userRouter