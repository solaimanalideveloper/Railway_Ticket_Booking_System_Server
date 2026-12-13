export type ApiEnvironment = {
  mongoUri: string;
  port: number;
  webOrigin: string;
};

const mongoProtocols = new Set(["mongodb:", "mongodb+srv:"]);

export function parseEnvironment(
  environment: NodeJS.ProcessEnv,
): ApiEnvironment {
  const portValue = environment.PORT ?? "3001";
  if (!/^[1-9]\d*$/.test(portValue)) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }

  const port = Number(portValue);
  if (!Number.isSafeInteger(port) || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }

  const mongoUri = environment.MONGODB_URI;
  if (!mongoUri) {
    throw new Error("MONGODB_URI must be set.");
  }

  let parsedMongoUri: URL;
  try {
    parsedMongoUri = new URL(mongoUri);
  } catch {
    throw new Error("MONGODB_URI must be a valid MongoDB connection URI.");
  }

  if (!mongoProtocols.has(parsedMongoUri.protocol) || !parsedMongoUri.hostname) {
    throw new Error("MONGODB_URI must be a valid MongoDB connection URI.");
  }

  const webOrigin = environment.WEB_ORIGIN;
  if (!webOrigin) {
    throw new Error("WEB_ORIGIN must be set.");
  }

  let parsedWebOrigin: URL;
  try {
    parsedWebOrigin = new URL(webOrigin);
  } catch {
    throw new Error("WEB_ORIGIN must be an HTTP or HTTPS origin.");
  }

  if (
    !["http:", "https:"].includes(parsedWebOrigin.protocol) ||
    parsedWebOrigin.origin !== webOrigin ||
    parsedWebOrigin.username ||
    parsedWebOrigin.password
  ) {
    throw new Error("WEB_ORIGIN must be an HTTP or HTTPS origin.");
  }

  return { mongoUri, port, webOrigin };
}
