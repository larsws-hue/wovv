import { requireChatGPTUser } from './chatgpt-auth';
import OrderApp from './order-app';
export default async function Home() { const user = await requireChatGPTUser('/'); return <OrderApp userName={user.displayName} />; }
