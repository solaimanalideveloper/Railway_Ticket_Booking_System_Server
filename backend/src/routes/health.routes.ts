import { Router } from "express";
import apiPackage from "../../package.json" with { type: "json" };

const router = Router();

router.get("/health", (_request, response) => {
  response.status(200).json({
    data: {
      status: "ok",
      version: apiPackage.version,
      uptimeSeconds: Math.floor(process.uptime()),
    },
  });
});

export default router;
