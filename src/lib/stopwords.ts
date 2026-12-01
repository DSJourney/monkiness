// Words that never count as a term when a posting is compared with a CV: the grammar of
// English and Spanish, plus the filler every job posting is made of. All lower case, without
// accents and without a plural "s", which is how words are compared (see terms.ts).

const ENGLISH = `a about above across after again against all also although always am among an and
any are around as at be because been before being below between both but by can cannot could did do
doe doing done down during each either else ever every few for from further get had ha have having he
her here him hi how however i if in into is it itself just least less let like made make many may me
might more most much must my near need never new no nor not now of off often on once one only onto or
other our out over own per rather same she should since so some such than that the their them then
there these they thi those through to too toward under until up upon u use used using very via wa we
well were what when where whether which while who whom whose why will with within without would yet
you your`

const SPANISH = `a al algo alguno ante antes aqui asi aun aunque bajo bien cada casi como con contra cual
cuando de del desde donde dos durante e el ella ello en entre era es esa ese eso esta estamo estan
estar este esto fue ha hace hacia han hasta hay la le lo ma me mi mientra muy nada ni no nos nosotro
nuestra nuestro o otra otro para pero poco por porque que quien se sea segun ser si sido siempre sin
sobre solo son su tambien tan tanto te tener tiene tienen toda todo tra tu un una uno usted vez y ya yo`

const POSTING_FILLER = `ability able applicant apply background based benefit candidate career company
culture curriculum cv day degree desirable environment equivalent essential etc example excellent experience
experienced good great help high ideal ideally including join key knowledge level looking minimum
month nice offer opportunity part people plu position preferred proven qualification relevant
required requirement resume responsibility responsible role similar skill strong successful support team
time tool understanding work working year
one two three four five six seven eight nine ten
uno tre cuatro cinco sei siete ocho nueve diez
anos busca buscamo capacidad conocimiento empresa equipo experiencia funcione habilidad incorporar
ofrecemo puesto requisito responsabilidad trabajo valorable`

export const STOP_WORDS: ReadonlySet<string> = new Set(
  `${ENGLISH} ${SPANISH} ${POSTING_FILLER}`.split(/\s+/),
)
