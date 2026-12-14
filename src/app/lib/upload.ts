import { supabase } from "./supabase";

const MAX_BYTES = 10 * 1024 * 1024; // igual ao limite do VTurb para imagem/GIF
const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

export const ACCEPT_ATTR = ACCEPTED_TYPES.join(",");

/** Envia para o bucket público `vsl-media` e devolve a URL final. */
export async function uploadImage(file: File, folder: string): Promise<string> {
  if (!ACCEPTED_TYPES.includes(file.type)) {
    throw new Error("Formato não aceito — use PNG, JPG, WEBP ou GIF.");
  }
  if (file.size > MAX_BYTES) {
    throw new Error("Arquivo maior que 10MB.");
  }

  const ext = file.name.split(".").pop()?.toLowerCase() || "png";
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;

  const { error } = await supabase.storage
    .from("vsl-media")
    .upload(path, file, { upsert: false, cacheControl: "31536000" });
  if (error) throw new Error(error.message);

  const { data } = supabase.storage.from("vsl-media").getPublicUrl(path);
  return data.publicUrl;
}
