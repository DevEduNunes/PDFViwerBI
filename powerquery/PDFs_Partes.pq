// Consulta "PDFs Contratos": gera uma linha por pedaço (até 30.000 caracteres) de cada PDF.
// Troque o caminho abaixo pela pasta onde estão os seus contratos.
let
    CaminhoPDFs = "C:\CAMINHO\PARA\Contratos\",
    NomePasta = "Dinamo",
    TamanhoPedaco = 30000,
    Origem = Folder.Files(CaminhoPDFs),
    SoPdf = Table.SelectRows(Origem, each Text.Lower([Extension]) = ".pdf"),
    Colunas = Table.SelectColumns(SoPdf, {"Folder Path", "Name", "Content"}),
    Renomeadas = Table.RenameColumns(Colunas, {{"Folder Path", "Caminho"}, {"Name", "Nome do arquivo"}}),
    ComPasta = Table.AddColumn(Renomeadas, "Pasta", each List.Last(Text.Split(Text.TrimEnd([Caminho], "\"), "\")), type text),
    SoPasta = Table.SelectRows(ComPasta, each [Pasta] = NomePasta),
    ComContrato = Table.AddColumn(SoPasta, "Contrato", each Text.Start([Nome do arquivo], Text.Length([Nome do arquivo]) - 4), type text),
    ComBase64 = Table.AddColumn(ComContrato, "Base64", each Binary.ToText([Content], BinaryEncoding.Base64), type text),
    ComTotal = Table.AddColumn(ComBase64, "Total de pedaços", each Number.RoundUp(Text.Length([Base64]) / TamanhoPedaco), Int64.Type),
    ComPedacos = Table.AddColumn(ComTotal, "Pedacos", each
        List.Transform(
            List.Numbers(0, [Total de pedaços]),
            (i) => [Ordem = i + 1, Trecho = Text.Middle([Base64], i * TamanhoPedaco, TamanhoPedaco)]
        ), type list),
    Expandida = Table.ExpandListColumn(ComPedacos, "Pedacos"),
    Pedacos = Table.ExpandRecordColumn(Expandida, "Pedacos", {"Ordem", "Trecho"}, {"Ordem", "Trecho"}),
    Final = Table.SelectColumns(Pedacos, {"Contrato", "Nome do arquivo", "Pasta", "Ordem", "Trecho", "Total de pedaços"})
in
    Final
