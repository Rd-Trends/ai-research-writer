function getNodeEnv(): string {
  if (typeof process !== "undefined" && process.env.NODE_ENV) {
    return process.env.NODE_ENV
  }
  return import.meta.env.MODE
}

export function isDev(): boolean {
  return getNodeEnv() === "development"
}

export function isProd(): boolean {
  return getNodeEnv() === "production"
}
