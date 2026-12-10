import { requestDemoToday } from '@/lib/demo-clock';
import { PanelView } from './components/panel-view';

// Painel gerencial da Cotação (pedido do Orsi): lado da Freitas, não é a
// Inteligência do portal do cliente. Dados de demonstração; `?hoje=AAAA-MM-DD`
// fixa o relógio, como nas outras telas.
export default function CotacaoPainelPage({
  searchParams,
}: {
  searchParams: { hoje?: string };
}) {
  return <PanelView today={requestDemoToday(searchParams.hoje)} />;
}
