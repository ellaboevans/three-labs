import { readFileSync } from "node:fs"; import zlib from "node:zlib";
function dec(f){const b=readFileSync(f);let p=8,w,h,ct,bd,idat=[];while(p<b.length){const l=b.readUInt32BE(p),t=b.toString("ascii",p+4,p+8);const d=b.subarray(p+8,p+8+l);if(t==="IHDR"){w=d.readUInt32BE(0);h=d.readUInt32BE(4);bd=d[8];ct=d[9];}if(t==="IDAT")idat.push(d);p+=12+l;}
const bpp=ct===6?4:3;const raw=zlib.inflateSync(Buffer.concat(idat));const out=Buffer.alloc(w*h*bpp);const st=w*bpp;
for(let y=0;y<h;y++){const ft=raw[y*(st+1)];for(let x=0;x<st;x++){const v=raw[y*(st+1)+1+x];const a=x>=bpp?out[y*st+x-bpp]:0,u=y?out[(y-1)*st+x]:0,c=x>=bpp&&y?out[(y-1)*st+x-bpp]:0;let r;
if(ft===0)r=v;else if(ft===1)r=v+a;else if(ft===2)r=v+u;else if(ft===3)r=v+((a+u)>>1);else{const pp=a+u-c,pa=Math.abs(pp-a),pb=Math.abs(pp-u),pc=Math.abs(pp-c);r=v+(pa<=pb&&pa<=pc?a:pb<=pc?u:c);}out[y*st+x]=r&255;}}
return {w,h,bpp,d:out};}
const [A,B,X0,Y0,X1,Y1]=process.argv.slice(2);const a=dec(A),b=dec(B);if(a.w!==b.w||a.h!==b.h)throw new Error("size");
let sum=0,sq=0,n=0,mx=0,sa=0;const lum=[];for(let i=0;i<a.w*a.h;i++){const px=i%a.w,py=(i/a.w)|0;if(X0&&(px<+X0||px>=+X1||py<+Y0||py>=+Y1))continue;for(let c=0;c<3;c++){const e=a.d[i*a.bpp+c]-b.d[i*b.bpp+c];sum+=Math.abs(e);sq+=e*e;n++;if(Math.abs(e)>mx)mx=Math.abs(e);}sa+=(a.d[i*a.bpp]+a.d[i*a.bpp+1]+a.d[i*a.bpp+2])/3;}
console.log(JSON.stringify({size:[a.w,a.h],meanAbsDiff:+(sum/n).toFixed(3),rms:+Math.sqrt(sq/n).toFixed(3),maxDiff:mx,meanLevel:+(sa/(a.w*a.h)).toFixed(2),meanAbsPctOfLevel:+(100*(sum/n)/(sa/(a.w*a.h))).toFixed(2)}));
