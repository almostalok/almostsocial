import { createHash } from 'node:crypto';
import { closeSync, openSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { PublicError, missing, type Config } from './config.js';
import { Db, json, now, uuid } from './db.js';

export const MAX_UPLOAD = 8_000_000;
export type Asset = {id:string;brand_id:string;storage_key:string;mime:string;width:number;height:number;bytes:number;sha256:string;
  origin:'upload'|'generated';prompt:string|null;alt_text:string;provider_metadata_json:string;created_at:string};
type Pixels = {bytes:Buffer;width:number;height:number};
const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function assetPath(cfg:Config,key:string) {
  if (!uuidPattern.test(key)) throw new PublicError('invalid_asset','Invalid stored asset identifier.',500);
  return join(cfg.DATA_DIR,'assets',key + '.webp');
}
export async function prepareAsset(input:Buffer,max = MAX_UPLOAD):Promise<Pixels> {
  if (!input.length || input.length > max) throw new PublicError('asset_size','Image is empty or exceeds the upload size limit.',413);
  const png = input.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  const jpeg = input.subarray(0,3).equals(Buffer.from([255,216,255]));
  const webp = input.subarray(0,4).toString() === 'RIFF' && input.subarray(8,12).toString() === 'WEBP';
  if (!png && !jpeg && !webp) throw new PublicError('asset_format','Upload a PNG, JPEG or WebP still image.',415);
  try {
    const image = sharp(input,{limitInputPixels:24_000_000,failOn:'warning'});
    const metadata = await image.metadata();
    if (!metadata.width || !metadata.height || metadata.width > 6000 || metadata.height > 6000 || (metadata.pages ?? 1) !== 1) throw new Error();
    const {data,info} = await image.rotate().webp({quality:90}).toBuffer({resolveWithObject:true});
    return {bytes:data,width:info.width,height:info.height};
  } catch { throw new PublicError('asset_invalid','Image is corrupt, animated or exceeds the supported dimensions.',422); }
}
export function saveAsset(db:Db,cfg:Config,files:string[],brandId:string,draftId:string,image:Pixels,options:{origin:Asset['origin'];altText:string;prompt?:string;metadata?:unknown}) {
  const id = uuid();
  const path = assetPath(cfg,id);
  const file = openSync(path,'wx',0o600);
  files.push(path);
  try { writeFileSync(file,image.bytes,{flush:true}); }
  finally { closeSync(file); }
  db.run('INSERT INTO assets VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',id,brandId,id,'image/webp',image.width,image.height,image.bytes.length,
    createHash('sha256').update(image.bytes).digest('hex'),options.origin,options.prompt ?? null,options.altText,json(options.metadata ?? {}),now());
  db.run('INSERT INTO draft_assets (draft_id,asset_id,sort_order) VALUES (?,?,COALESCE((SELECT max(sort_order)+1 FROM draft_assets WHERE draft_id=?),0))',draftId,id,draftId);
  return id;
}
export function assetTransaction<T>(db:Db,fn:(files:string[])=>T) {
  const files:string[] = [];
  try { return db.transaction(() => fn(files)); }
  catch (error) {
    for (const file of files) {
      try { rmSync(file,{force:true}); }
      catch { console.error('Could not remove a rolled-back asset file. Check DATA_DIR permissions.'); }
    }
    throw error;
  }
}
export function requireAsset(db:Db,brandId:string,id:string) {
  const asset = db.get<Asset>('SELECT * FROM assets WHERE id=? AND brand_id=?',id,brandId);
  if (!asset) throw missing('Asset');
  return asset;
}
export function prune(db:Db,brandId:string) {
  const unused = db.all<Pick<Asset,'id'|'storage_key'>>('SELECT id,storage_key FROM assets a WHERE brand_id=? AND NOT EXISTS (SELECT 1 FROM draft_assets da WHERE da.asset_id=a.id)',brandId);
  for (const file of unused) db.run('DELETE FROM assets WHERE id=?',file.id);
  return unused.map(file => file.storage_key);
}
export function removeFiles(cfg:Config,keys:string[]) {
  for (const key of keys) {
    try { rmSync(assetPath(cfg,key),{force:true}); }
    catch { console.error('Could not remove an unreferenced asset file. Check DATA_DIR permissions.'); }
  }
}
