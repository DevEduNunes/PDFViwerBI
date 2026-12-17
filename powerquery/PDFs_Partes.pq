let
    CaminhoPDFs = "C:\CAMINHO\PARA\Contratos\",
    TamanhoPedaco = 30000,
    Origem = Folder.Files(CaminhoPDFs),
    SoPdf = Table.SelectRows(Origem, each Text.Lower([Extension]) = ".pdf"),
    Colunas = Table.SelectColumns(SoPdf, {"Folder Path", "Name", "Content"}),
    Renomeadas = Table.RenameColumns(Colunas, {{"Folder Path", "Caminho"}, {"Name", "Nome do arquivo"}}),
    ComPasta = Table.AddColumn(Renomeadas, "Pasta", each List.Last(Text.Split(Text.TrimEnd([Caminho], "\"), "\")), type text),
    SoDinamo = Table.SelectRows(ComPasta, each [Pasta] = "Dinamo"),
    ComContrato = Table.AddColumn(SoDinamo, "Contrato", each Text.Start([Nome do arquivo], Text.Length([Nome do arquivo]) - 4), type text),
    ComBase64 = Table.AddColumn(ComContrato, "Base64", each Binary.ToText([Content], BinaryEncoding.Base64), type text),
    ComPedacos = Table.AddColumn(ComBase64, "Pedacos", each
        List.Transform(
            List.Numbers(0, Number.RoundUp(Text.Length([Base64]) / TamanhoPedaco)),
            (i) => [Ordem = i + 1, Trecho = Text.Middle([Base64], i * TamanhoPedaco, TamanhoPedaco)]
        ), type list),
    Expandida = Table.ExpandListColumn(ComPedacos, "Pedacos"),
    Pedacos = Table.ExpandRecordColumn(Expandida, "Pedacos", {"Ordem", "Trecho"}, {"Ordem", "Trecho"}),
    Final = Table.SelectColumns(Pedacos, {"Contrato", "Nome do arquivo", "Pasta", "Ordem", "Trecho"})
in
    Final
