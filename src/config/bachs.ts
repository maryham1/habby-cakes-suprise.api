
import { Bachs } from "@bachs/sdk";

const apiKey = process.env.BACHS_API_KEY;

if (!apiKey) {
  throw new Error(
    "BACHS_API_KEY is missing. Add your Bachs secret key to the environment variables."
  );
}

if (
  !apiKey.startsWith("sk_sandbox_") &&
  !apiKey.startsWith("sk_live_")
) {
  throw new Error(
    "Invalid Bachs API key. Use a valid sandbox or live secret key."
  );
}

export const bachs = new Bachs({
  apiKey,
});

export const bachsEnvironment = apiKey.startsWith("sk_live_")
  ? "production"
  : "sandbox";
