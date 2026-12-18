import { Router } from "express";
import { getLeaderboard } from "../controllers/user.controller";
import userRouter from "./user.router";

const indexRouter = Router();

indexRouter.use("/user", userRouter);
indexRouter.get("/leaderboard", getLeaderboard);
indexRouter.get("/health", (_req, _res) => {
    _res.json({ ok: true });
});

export default indexRouter;