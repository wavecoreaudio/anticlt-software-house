// Documentação da API (fonte única).
// A página /docs mostra esta lista; o README tem um resumo.
// acesso: publico | logado | cliente | prestador | admin

const ROTAS_DOCUMENTADAS = [
  {
    grupo: 'Autenticação',
    rotas: [
      { metodo: 'POST', caminho: '/api/auth/cadastro', acesso: 'publico', descricao: 'Cria conta de cliente ou de prestador (em transação atômica). O prestador envia também o perfil e as respostas específicas da categoria.',
        corpo: { nome: 'Roberto da Silva', email: 'roberto@exemplo.com', senha: '123456', tipo: 'prestador', telefone: '69999990000', aceitou_termos: true,
          prestador: { categoria_id: 1, titulo: 'Eletricista residencial', bairro: 'Centro', anos_experiencia: 5, disponivel: true, dados_especificos: { area_atuacao: 'Residencial', nr10: 'Sim', servicos: ['Iluminação'] } } },
        resposta: { token: '…', usuario: { id: 30, nome: 'Roberto da Silva', tipo: 'prestador' } } },
      { metodo: 'POST', caminho: '/api/auth/login', acesso: 'publico', descricao: 'Entra numa área (cliente, prestador ou admin). Cada área só aceita o seu tipo de conta. 5 erros seguidos bloqueiam por 15 minutos.',
        corpo: { email: 'contato@mercadinho.exemplo', senha: '123456', area: 'cliente' }, resposta: { token: '…', usuario: { id: 2, tipo: 'contratante' } } },
      { metodo: 'POST', caminho: '/api/auth/logout', acesso: 'logado', descricao: 'Encerra a sessão atual.' },
      { metodo: 'GET', caminho: '/api/auth/eu', acesso: 'logado', descricao: 'Dados do usuário logado. A sessão vale 7 dias.' },
    ],
  },
  {
    grupo: 'Categorias e campos específicos',
    rotas: [
      { metodo: 'GET', caminho: '/api/categorias', acesso: 'publico', descricao: 'Lista as categorias com ícone, número de prestadores e de vagas abertas.' },
      { metodo: 'GET', caminho: '/api/categorias/:id/campos', acesso: 'publico', descricao: 'Perguntas específicas do cadastro daquela categoria.' },
      { metodo: 'POST', caminho: '/api/categorias', acesso: 'admin', descricao: 'Cria categoria com ícone.', corpo: { nome: 'Serralheiro', descricao: 'Portões e grades', icone: 'escudo' } },
      { metodo: 'PUT', caminho: '/api/categorias/:id', acesso: 'admin', descricao: 'Edita nome, descrição e ícone.' },
      { metodo: 'DELETE', caminho: '/api/categorias/:id', acesso: 'admin', descricao: 'Exclui, desde que não tenha prestadores nem vagas.' },
      { metodo: 'POST', caminho: '/api/categorias/:id/campos', acesso: 'admin', descricao: 'Adiciona pergunta específica (texto, select ou multipla) à categoria.', corpo: { rotulo: 'Possui NR-10?', tipo: 'select', opcoes: ['Sim', 'Não'], obrigatorio: true } },
      { metodo: 'PUT', caminho: '/api/categorias/:id/campos/:campoId', acesso: 'admin', descricao: 'Edita uma pergunta específica da categoria.' },
      { metodo: 'DELETE', caminho: '/api/categorias/:id/campos/:campoId', acesso: 'admin', descricao: 'Remove uma pergunta específica da categoria.' },
    ],
  },
  {
    grupo: 'Prestadores, portfólio e fotos',
    rotas: [
      { metodo: 'GET', caminho: '/api/prestadores?categoria=&busca=&bairro=&nota_min=&disponivel=&ordem=&pagina=1&limite=9', acesso: 'publico',
        descricao: 'Portfólio paginado no banco com busca tolerante a acentos. ordem: recentes, avaliacao, experiencia, nome. Para cliente logado, cada item traz "favorito".',
        resposta: { itens: ['…'], total: 16, pagina: 1, limite: 9, paginas: 2 } },
      { metodo: 'GET', caminho: '/api/prestadores/bairros', acesso: 'publico', descricao: 'Bairros que têm prestador (usado no filtro).' },
      { metodo: 'GET', caminho: '/api/prestadores/:id', acesso: 'publico', descricao: 'Perfil público com fotos, disponibilidade, campos específicos e média das avaliações.' },
      { metodo: 'GET', caminho: '/api/prestadores/eu/perfil', acesso: 'prestador', descricao: 'Perfil do prestador logado.' },
      { metodo: 'PUT', caminho: '/api/prestadores/eu/perfil', acesso: 'prestador', descricao: 'Atualiza o perfil (inclusive categoria, disponibilidade e respostas específicas).' },
      { metodo: 'POST', caminho: '/api/prestadores/eu/fotos', acesso: 'prestador', descricao: 'Envia foto em base64 (PNG, JPG ou WEBP, até 3 MB, máximo 8). A resposta traz o caminho /api/fotos/:id.', corpo: { imagem: 'data:image/jpeg;base64,…', legenda: 'Opcional' } },
      { metodo: 'PUT', caminho: '/api/prestadores/eu/fotos/ordem', acesso: 'prestador', descricao: 'Reordena as fotos do carrossel (a primeira vira capa).', corpo: { ids: [12, 9, 10] } },
      { metodo: 'PATCH', caminho: '/api/prestadores/eu/fotos/:fotoId', acesso: 'prestador', descricao: 'Atualiza a legenda de uma foto.', corpo: { legenda: 'Troca de quadro elétrico' } },
      { metodo: 'DELETE', caminho: '/api/prestadores/eu/fotos/:fotoId', acesso: 'prestador', descricao: 'Apaga uma foto.' },
      { metodo: 'GET', caminho: '/api/prestadores/eu/interesses', acesso: 'prestador', descricao: 'Vagas em que o prestador demonstrou interesse (inclui status "selecionado").' },
      { metodo: 'GET', caminho: '/api/prestadores/eu/avaliacoes', acesso: 'prestador', descricao: 'Avaliações recebidas.' },
      { metodo: 'GET', caminho: '/api/fotos/:id', acesso: 'publico', descricao: 'Imagem enviada por um prestador, entregue com cache de 1 dia. Guardada no banco (funciona no PC e na Vercel).' },
    ],
  },
  {
    grupo: 'Avaliações',
    rotas: [
      { metodo: 'GET', caminho: '/api/prestadores/:id/avaliacoes', acesso: 'publico', descricao: 'Lista, média e distribuição por estrelas. Para cliente logado, traz "minha".',
        resposta: { media: 4.7, total: 6, distribuicao: [{ nota: 5, total: 4 }], minha: null, itens: ['…'] } },
      { metodo: 'POST', caminho: '/api/prestadores/:id/avaliacoes', acesso: 'cliente', descricao: 'Cria ou atualiza a avaliação do cliente (uma por prestador).', corpo: { nota: 5, comentario: 'Pontual e caprichoso.' } },
      { metodo: 'DELETE', caminho: '/api/prestadores/:id/avaliacoes', acesso: 'cliente', descricao: 'Apaga a própria avaliação.' },
    ],
  },
  {
    grupo: 'Favoritos',
    rotas: [
      { metodo: 'GET', caminho: '/api/favoritos', acesso: 'cliente', descricao: 'Prestadores salvos.' },
      { metodo: 'POST', caminho: '/api/favoritos/:prestadorId', acesso: 'cliente', descricao: 'Salva um prestador.' },
      { metodo: 'DELETE', caminho: '/api/favoritos/:prestadorId', acesso: 'cliente', descricao: 'Remove dos salvos.' },
    ],
  },
  {
    grupo: 'Chat',
    rotas: [
      { metodo: 'POST', caminho: '/api/conversas', acesso: 'logado', descricao: 'Abre (ou reaproveita) uma conversa. Cliente envia prestador_id; prestador envia vaga_id para falar com o cliente da vaga.',
        corpo: { prestador_id: 3 }, resposta: { id: 7 } },
      { metodo: 'GET', caminho: '/api/conversas', acesso: 'logado', descricao: 'Minhas conversas com a última mensagem e o número de não lidas.' },
      { metodo: 'GET', caminho: '/api/conversas/nao-lidas', acesso: 'logado', descricao: 'Total de mensagens não lidas (contador do cabeçalho).' },
      { metodo: 'GET', caminho: '/api/conversas/:id/mensagens?depois=0&com_lidas=1', acesso: 'logado', descricao: 'Mensagens novas após "depois". Com com_lidas=1 retorna também o último ID lido pelo destinatário (recibo ✓✓).' },
      { metodo: 'POST', caminho: '/api/conversas/:id/mensagens', acesso: 'logado', descricao: 'Envia mensagem (até 1000 caracteres).', corpo: { texto: 'Olá! Pode amanhã às 8h?' } },
    ],
  },
  {
    grupo: 'Vagas de diária',
    rotas: [
      { metodo: 'GET', caminho: '/api/vagas?categoria=&busca=&bairro=&ordem=&status=aberta&paginado=1&pagina=1&limite=10', acesso: 'publico', descricao: 'Vagas abertas (ou encerradas) com busca sem acento, filtro por bairro, ordenação e paginação opcional.' },
      { metodo: 'GET', caminho: '/api/vagas/bairros', acesso: 'publico', descricao: 'Bairros com vagas abertas.' },
      { metodo: 'GET', caminho: '/api/vagas/minhas', acesso: 'cliente', descricao: 'Vagas publicadas pelo cliente logado.' },
      { metodo: 'POST', caminho: '/api/vagas', acesso: 'cliente', descricao: 'Publica vaga com valor estimado opcional.', corpo: { titulo: 'Trocar tomadas', categoria_id: 1, valor_estimado: 'R$ 200/diária', data_servico: '2026-12-01', horario: '8h às 12h', bairro: 'Centro', descricao: '…' } },
      { metodo: 'PUT', caminho: '/api/vagas/:id', acesso: 'cliente', descricao: 'Edita, encerra ou reabre (status: aberta | encerrada). Admin também pode moderar.' },
      { metodo: 'DELETE', caminho: '/api/vagas/:id', acesso: 'cliente', descricao: 'Exclui a vaga (dono ou admin).' },
      { metodo: 'GET', caminho: '/api/vagas/:id/interessados', acesso: 'cliente', descricao: 'Prestadores interessados com nota, mensagem e status de seleção.' },
      { metodo: 'PATCH', caminho: '/api/vagas/:id/interessados/:interesseId', acesso: 'cliente', descricao: 'Marca ou remove um interessado como "selecionado".', corpo: { status: 'selecionado' } },
      { metodo: 'POST', caminho: '/api/vagas/:id/interesse', acesso: 'prestador', descricao: 'Demonstra interesse com mensagem opcional.', corpo: { mensagem: 'Tenho disponibilidade nesse horário.' } },
      { metodo: 'DELETE', caminho: '/api/vagas/:id/interesse', acesso: 'prestador', descricao: 'Retira o interesse.' },
    ],
  },
  {
    grupo: 'Minha conta (LGPD)',
    rotas: [
      { metodo: 'PUT', caminho: '/api/conta', acesso: 'logado', descricao: 'Edita nome e telefone; troca a senha (derruba as outras sessões).', corpo: { nome: '…', senha_atual: '…', nova_senha: '…' } },
      { metodo: 'GET', caminho: '/api/conta/dados', acesso: 'logado', descricao: 'Baixa uma cópia de todos os dados da conta em JSON (direito de acesso da LGPD).' },
      { metodo: 'DELETE', caminho: '/api/conta', acesso: 'logado', descricao: 'Exclui a conta e tudo ligado a ela (direito de eliminação da LGPD).' },
    ],
  },
  {
    grupo: 'Dashboard, moderação e administração',
    rotas: [
      { metodo: 'POST', caminho: '/api/acessos', acesso: 'publico', descricao: 'Registra busca, visualização ou contato (alimenta "serviços mais procurados").', corpo: { tipo: 'busca', categoria: 'eletricista' } },
      { metodo: 'GET', caminho: '/api/dashboard?dias=30', acesso: 'admin', descricao: 'Totais, comparativos com período anterior, taxa de contato, inscrições por dia, procura, melhores avaliados e últimas inscrições.' },
      { metodo: 'GET', caminho: '/api/dashboard/usuarios?tipo=&busca=', acesso: 'admin', descricao: 'Lista de contas.' },
      { metodo: 'PATCH', caminho: '/api/dashboard/usuarios/:id', acesso: 'admin', descricao: 'Ativa ou desativa uma conta.', corpo: { ativo: false } },
      { metodo: 'DELETE', caminho: '/api/dashboard/usuarios/:id', acesso: 'admin', descricao: 'Exclui uma conta.' },
      { metodo: 'GET', caminho: '/api/dashboard/vagas?status=&busca=', acesso: 'admin', descricao: 'Lista todas as vagas para moderação.' },
      { metodo: 'GET', caminho: '/api/dashboard/avaliacoes?nota=&busca=', acesso: 'admin', descricao: 'Lista todas as avaliações para moderação.' },
      { metodo: 'DELETE', caminho: '/api/dashboard/avaliacoes/:id', acesso: 'admin', descricao: 'Remove uma avaliação abusiva (registrado na auditoria).' },
      { metodo: 'GET', caminho: '/api/dashboard/exportar/:tipo?dias=', acesso: 'admin', descricao: 'Baixa CSV protegido contra fórmulas (abre no Excel). tipo: usuarios, procura (aceita dias=7|30|90), vagas, avaliacoes ou auditoria.' },
      { metodo: 'GET', caminho: '/api/dashboard/auditoria?acao=&pagina=1', acesso: 'admin', descricao: 'Registro de ações: logins, cadastros, vagas, moderação e ações do admin.' },
    ],
  },
];

module.exports = { ROTAS_DOCUMENTADAS };
