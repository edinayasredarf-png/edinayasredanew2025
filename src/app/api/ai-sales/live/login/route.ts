import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { login, logout } from "@/lib/server/aiSales/liveAuth";

const credentials=z.object({email:z.string().trim().email().max(254),password:z.string().min(1).max(512)});
const headers={"Cache-Control":"no-store"};
export async function POST(req: Request) {
  const data=credentials.safeParse(await req.json().catch(()=>null));
  if(!data.success) return NextResponse.json({error:"Введите почту и пароль"},{status:400,headers});
  try {
    return NextResponse.json(await login(data.data.email,data.data.password),{headers});
  } catch(e) {
    const code=(e as {status?:number}).status;
    const status=code===401 || code===403 || code===429 ? code : 503;
    const error=status===401?"Проверьте почту и пароль Единой среды":status===403?"Нет доступа к речевой аналитике. Обратитесь к руководителю.":status===429?"Повторите вход через 5 минут":"Сервис входа временно недоступен";
    return NextResponse.json({error},{status,headers});
  }
}
export async function DELETE(req:Request) {
  try { logout(req); } catch { /* already signed out */ }
  return new Response(null,{status:204,headers});
}
