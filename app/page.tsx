import { requireChatGPTUser } from './chatgpt-auth';
import OrderApp from './order-app';
export default async function Home() { await requireChatGPTUser('/'); return <OrderApp />; }
