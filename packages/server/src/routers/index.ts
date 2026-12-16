import { Router } from "express";
import userRouter from "./user.router";

const indexRouter = Router()

indexRouter.use("/user", userRouter)
indexRouter.get('/health', (_req, _res) => {
    _res.json({ ok: true });
})

export default indexRouter