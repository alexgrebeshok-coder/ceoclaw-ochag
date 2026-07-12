export interface ForemanFixture {
  id: string;
  text: string;
  expect: {
    station: string | null;
    activity: string | null;
    machineType: string | null;
    candidateCodes: string[];
    workStatus: 'matched' | 'partial' | 'unknown';
    equipmentTypes: string[];
    remarks?: string[];
    volumeUnknown?: boolean;
  };
}

export const foremanFixtures: ForemanFixture[] = [
  {
    id: 'pk11-planning-grader-roller',
    text:
      'на пикете одиннадцать плюс двадцать закончили планировку, грейдер один, катка два прохода, щебень не подвезли',
    expect: {
      station: 'ПК 11+20',
      activity: 'планировка_грунта',
      machineType: 'автогрейдер',
      candidateCodes: ['E-ZP-01', 'E-ZP-02'],
      workStatus: 'matched',
      equipmentTypes: ['автогрейдер', 'каток'],
      remarks: ['щебень не подвезли'],
      volumeUnknown: true,
    },
  },
  {
    id: 'pk5-compaction',
    text: 'сегодня на участке ПК 5 плюс 100 уплотняли грунт, каток работал, объём 120 м3',
    expect: {
      station: 'ПК 5+100',
      activity: 'уплотнение_грунта',
      machineType: 'каток',
      candidateCodes: ['E-ZP-03'],
      workStatus: 'matched',
      equipmentTypes: ['каток'],
      volumeUnknown: false,
    },
  },
  {
    id: 'asphalt-lay',
    text: 'укладывали асфальт на пикете три плюс пятьдесят, асфальтоукладчик один, самосвалов четыре',
    expect: {
      station: 'ПК 3+50',
      activity: 'укладка_асфальта',
      machineType: 'асфальтоукладчик',
      candidateCodes: ['E-PV-01', 'E-PV-02'],
      workStatus: 'matched',
      equipmentTypes: ['асфальтоукладчик', 'самосвал'],
    },
  },
  {
    id: 'unknown-excavation',
    text: 'вчера копали котлован без техники, объём не снимали',
    expect: {
      station: null,
      activity: null,
      machineType: null,
      candidateCodes: [],
      workStatus: 'unknown',
      equipmentTypes: [],
      volumeUnknown: true,
    },
  },
];
