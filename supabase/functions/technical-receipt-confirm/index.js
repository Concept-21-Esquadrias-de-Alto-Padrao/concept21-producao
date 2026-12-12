/* global Deno */
import { confirmationHandler } from "./handler.ts";
import { receiptEnvironment } from "./environments.ts";

const environment = receiptEnvironment(Deno.env.get("SUPABASE_URL"));
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!environment || !serviceKey) throw new Error("Ambiente de confirmação técnica não configurado.");
Deno.serve(confirmationHandler({ ...environment, serviceKey }));
