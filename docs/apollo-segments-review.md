# Revisão do catálogo de segmentos da Apollo (candidatos)

**Nada deste arquivo está em produção.** O seed cria os 15 segmentos como
*pendentes de revisão* (`active = false`): eles só aparecem na busca depois
que o membro revisar e ativar cada um na tela de administração do catálogo.
Sinônimos, códigos NAICS/SIC e palavras-chave abaixo são **candidatos**.

Como revisar: ajuste a lista (ou peça o ajuste), depois ative o segmento no
admin. Palavras-chave de baixa especificidade ficam marcadas com `(!)`: são
importadas e a validação por contagem decide se continuam ativas.

## Constante `APOLLO_LOW_SPECIFICITY_TERMS`

Termos de baixa especificidade (`src/lib/integrations/apollo-catalog.ts`).
São importados no seed, mas a colheita não os grava e o job de validação não
os conta (nenhuma chamada à Apollo): ficam sempre `INACTIVE`, nunca
sugeridos como chips. Palavras `DISABLED` não são tocadas:

- b2c
- services
- alliance
- accessibility
- safety standards
- accreditation
- medical
- health care
- healthcare
- advanced infrastructure

A busca só sugere palavras-chave validadas (ativas): as ainda não contadas
(pendentes), as com contagem 0 e as desligadas no admin ficam de fora.

A contagem (0 crédito) usa `APOLLO_CATALOG_API_KEY` quando existe; senão, em
rodízio, a chave de workspaces com Apollo conectada e válida, só para busca de
contagem, sem gravar nada do workspace no catálogo.

Palavra-chave desligada no admin fica bloqueada (`DISABLED`): o job de
validação não a reconta nem a religa.

## Saúde (`saude`)

- Sinônimos: saúde, saude, hospital, clínica, clinica, médico, medico, hospitalar, health
- NAICS: 62
- SIC: 8062, 8011, 8071
- Palavras-chave (106):
  - hospitals & health care
  - hospital
  - regional hospital
  - emergency care
  - intensive care
  - maternal child care
  - hospital infrastructure
  - emergency services
  - healthcare services
  - digital hemodynamics
  - hospital accessibility resources
  - diagnostic and therapeutic procedures
  - pediatrics
  - medical specialties
  - medical procedures
  - hospital care
  - patient-centered care
  - health insurance
  - patient safety standards
  - therapeutic procedures
  - medical equipment
  - telemedicine
  - diagnostic center
  - diagnostic laboratory
  - medical research
  - patient care
  - healthcare infrastructure
  - medical innovation in brazil
  - cardiology
  - brazil healthcare
  - hemodynamics digital system
  - diagnostic imaging
  - intensive care units
  - b2c (!)
  - hospital services
  - healthcare excellence
  - advanced infrastructure (!)
  - diagnostic procedures
  - medical innovation
  - healthcare (!)
  - patient safety
  - advanced cardiology diagnostics
  - telehealth
  - medical diagnostics
  - safety standards (!)
  - dermatology
  - medical technology
  - plastic surgery
  - oncology
  - community health services
  - ambulatory oncology
  - community healthcare
  - specialized surgeries
  - advanced medical equipment
  - accessibility resources
  - medical staff
  - physical therapy
  - patient safety protocols
  - endoluminal appendectomy
  - services (!)
  - healthcare technology
  - medical equipment for hospitals
  - accessibility features
  - general medical and surgical hospitals
  - medical services
  - endoscopy
  - alliance (!)
  - hemodynamic
  - renal dialysis
  - outpatient services
  - laboratory tests
  - surgical clinic
  - accreditation (!)
  - healthcare providers
  - multidisciplinary teams
  - accessibility (!)
  - preventive health
  - patient education
  - health insurance partnerships
  - virtual health
  - surgical procedures
  - rehabilitation services
  - clinical governance
  - health awareness programs
  - dietary counseling
  - cardiac rehabilitation
  - stress testing
  - ambulatory surgery
  - specialty clinics
  - dialysis treatment
  - continuous renal replacement therapy
  - hospital accreditation
  - community health
  - patient follow-up
  - elearning in healthcare
  - medical training
  - healthcare innovation
  - patient engagement
  - medical records management
  - chronic disease management
  - hospital & health care
  - health care (!)
  - health, wellness & fitness
  - health care information technology
  - medical (!)
  - physiotherapy

## Educação (`educacao`)

- Sinônimos: educação, educacao, escola, ensino, faculdade, universidade, colégio, curso
- NAICS: 61
- SIC: 8211, 8221, 8299
- Palavras-chave (10):
  - education management
  - higher education
  - primary/secondary education
  - e-learning
  - professional training & coaching
  - schools
  - universities
  - online courses
  - edtech
  - vocational training

## Varejo (`varejo`)

- Sinônimos: varejo, loja, comércio, comercio, lojista, supermercado, e-commerce
- NAICS: 44-45
- SIC: 5311, 5399, 5411
- Palavras-chave (10):
  - retail
  - consumer goods
  - supermarkets
  - e-commerce
  - omnichannel
  - retail stores
  - apparel & fashion
  - department stores
  - convenience stores
  - point of sale

## Indústria (`industria`)

- Sinônimos: indústria, industria, fábrica, fabrica, manufatura, industrial, fabricante
- NAICS: 31-33
- SIC: (nenhum)
- Palavras-chave (10):
  - manufacturing
  - industrial automation
  - machinery
  - mechanical or industrial engineering
  - plastics
  - chemicals
  - metal fabrication
  - industrial equipment
  - production lines
  - factory

## Construção (`construcao`)

- Sinônimos: construção, construcao, construtora, obra, engenharia civil, incorporadora, imobiliária
- NAICS: 23
- SIC: 1521, 1531, 1542
- Palavras-chave (10):
  - construction
  - civil engineering
  - building materials
  - real estate development
  - infrastructure construction
  - residential construction
  - commercial construction
  - architecture & planning
  - contractors
  - heavy construction

## Tecnologia (`tecnologia`)

- Sinônimos: tecnologia, ti, software, tecnologia da informação, tecnologia da informacao, saas, sistemas
- NAICS: 5112, 5415, 518
- SIC: 7371, 7372, 7373
- Palavras-chave (10):
  - information technology & services
  - computer software
  - saas
  - software development
  - cloud computing
  - cybersecurity
  - it consulting
  - managed services
  - artificial intelligence
  - data analytics

## Financeiro (`financeiro`)

- Sinônimos: financeiro, banco, finanças, financas, seguradora, investimentos, fintech, crédito, credito
- NAICS: 52
- SIC: 6021, 6211, 6311
- Palavras-chave (10):
  - financial services
  - banking
  - insurance
  - investment management
  - fintech
  - capital markets
  - credit
  - payments
  - wealth management
  - venture capital & private equity

## Agro (`agro`)

- Sinônimos: agro, agronegócio, agronegocio, agricultura, agropecuária, agropecuaria, fazenda, rural
- NAICS: 11
- SIC: 0111, 0191, 0200
- Palavras-chave (10):
  - farming
  - agriculture
  - agribusiness
  - crop production
  - livestock
  - dairy
  - fishery
  - agricultural inputs
  - grain
  - ranching

## Logística (`logistica`)

- Sinônimos: logística, logistica, transporte, frete, transportadora, armazém, armazem, supply chain
- NAICS: 48-49
- SIC: 4213, 4731, 4225
- Palavras-chave (10):
  - logistics & supply chain
  - transportation/trucking/railroad
  - warehousing
  - freight
  - package/freight delivery
  - maritime
  - airlines/aviation
  - fleet management
  - last mile delivery
  - supply chain management

## Jurídico (`juridico`)

- Sinônimos: jurídico, juridico, advocacia, advogado, escritório de advocacia, escritorio de advocacia, direito
- NAICS: 5411
- SIC: 8111
- Palavras-chave (10):
  - law practice
  - legal services
  - law enforcement
  - legal tech
  - corporate law
  - litigation
  - intellectual property
  - compliance
  - notary
  - arbitration

## Contábil (`contabil`)

- Sinônimos: contábil, contabil, contabilidade, contador, escritório contábil, escritorio contabil, fiscal
- NAICS: 5412
- SIC: 8721
- Palavras-chave (10):
  - accounting
  - bookkeeping
  - tax preparation
  - payroll
  - auditing
  - financial reporting
  - tax consulting
  - business advisory
  - fiscal compliance
  - outsourced accounting

## Turismo (`turismo`)

- Sinônimos: turismo, viagem, hotel, hotelaria, pousada, agência de viagens, agencia de viagens
- NAICS: 7211, 4872, 561510
- SIC: 7011, 4724
- Palavras-chave (10):
  - leisure, travel & tourism
  - hospitality
  - hotels
  - travel agency
  - resorts
  - tour operator
  - vacation rentals
  - ecotourism
  - airlines
  - event tourism

## Alimentos (`alimentos`)

- Sinônimos: alimentos, alimentício, alimenticio, comida, bebidas, frigorífico, frigorifico, restaurante
- NAICS: 311, 312, 722
- SIC: 2011, 2024, 5812
- Palavras-chave (10):
  - food & beverages
  - food production
  - restaurants
  - beverages
  - meat processing
  - dairy products
  - bakery
  - packaged foods
  - catering
  - food service

## Energia (`energia`)

- Sinônimos: energia, elétrica, eletrica, solar, renovável, renovavel, petróleo, petroleo, utilities
- NAICS: 22, 211, 2211
- SIC: 4911, 4924
- Palavras-chave (10):
  - utilities
  - renewables & environment
  - oil & energy
  - solar energy
  - electricity distribution
  - wind power
  - biofuels
  - energy efficiency
  - power generation
  - natural gas

## Telecom (`telecom`)

- Sinônimos: telecom, telecomunicações, telecomunicacoes, provedor de internet, isp, operadora, fibra óptica, fibra optica
- NAICS: 517
- SIC: 4813, 4812
- Palavras-chave (10):
  - telecommunications
  - wireless
  - internet service provider
  - fiber optics
  - broadband
  - mobile networks
  - voip
  - network infrastructure
  - satellite communications
  - data centers

