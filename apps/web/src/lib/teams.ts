// Jersey options: team colors and city text only (no league or team logos).
// [abbreviation, city/club text, primary, secondary]
type T = [string, string, string, string];

export const TEAMS: Record<'NFL' | 'NBA' | 'MLS', T[]> = {
  NFL: [
    ['ARI', 'Arizona', '#97233f', '#ffffff'], ['ATL', 'Atlanta', '#a71930', '#000000'], ['BAL', 'Baltimore', '#241773', '#9e7c0c'],
    ['BUF', 'Buffalo', '#00338d', '#c60c30'], ['CAR', 'Carolina', '#0085ca', '#101820'], ['CHI', 'Chicago', '#0b162a', '#c83803'],
    ['CIN', 'Cincinnati', '#fb4f14', '#000000'], ['CLE', 'Cleveland', '#311d00', '#ff3c00'], ['DAL', 'Dallas', '#003594', '#869397'],
    ['DEN', 'Denver', '#fb4f14', '#002244'], ['DET', 'Detroit', '#0076b6', '#b0b7bc'], ['GB', 'Green Bay', '#203731', '#ffb612'],
    ['HOU', 'Houston', '#03202f', '#a71930'], ['IND', 'Indianapolis', '#002c5f', '#ffffff'], ['JAX', 'Jacksonville', '#006778', '#d7a22a'],
    ['KC', 'Kansas City', '#e31837', '#ffb81c'], ['LV', 'Las Vegas', '#000000', '#a5acaf'], ['LAC', 'LA (AFC)', '#0080c6', '#ffc20e'],
    ['LAR', 'LA (NFC)', '#003594', '#ffa300'], ['MIA', 'Miami', '#008e97', '#fc4c02'], ['MIN', 'Minnesota', '#4f2683', '#ffc62f'],
    ['NE', 'New England', '#002244', '#c60c30'], ['NO', 'New Orleans', '#101820', '#d3bc8d'], ['NYG', 'NY (NFC)', '#0b2265', '#a71930'],
    ['NYJ', 'NY (AFC)', '#125740', '#ffffff'], ['PHI', 'Philadelphia', '#004c54', '#a5acaf'], ['PIT', 'Pittsburgh', '#101820', '#ffb612'],
    ['SF', 'San Francisco', '#aa0000', '#b3995d'], ['SEA', 'Seattle', '#002244', '#69be28'], ['TB', 'Tampa Bay', '#d50a0a', '#34302b'],
    ['TEN', 'Tennessee', '#0c2340', '#4b92db'], ['WAS', 'Washington', '#5a1414', '#ffb612'],
  ],
  NBA: [
    ['ATL', 'Atlanta', '#e03a3e', '#c1d32f'], ['BOS', 'Boston', '#007a33', '#ffffff'], ['BKN', 'Brooklyn', '#000000', '#ffffff'],
    ['CHA', 'Charlotte', '#1d1160', '#00788c'], ['CHI', 'Chicago', '#ce1141', '#000000'], ['CLE', 'Cleveland', '#860038', '#fdbb30'],
    ['DAL', 'Dallas', '#00538c', '#b8c4ca'], ['DEN', 'Denver', '#0e2240', '#fec524'], ['DET', 'Detroit', '#c8102e', '#1d42ba'],
    ['GSW', 'Golden State', '#1d428a', '#ffc72c'], ['HOU', 'Houston', '#ce1141', '#ffffff'], ['IND', 'Indiana', '#002d62', '#fdbb30'],
    ['LAC', 'LA (Clippers)', '#c8102e', '#1d428a'], ['LAL', 'LA (Lakers)', '#552583', '#fdb927'], ['MEM', 'Memphis', '#5d76a9', '#12173f'],
    ['MIA', 'Miami', '#98002e', '#f9a01b'], ['MIL', 'Milwaukee', '#00471b', '#eee1c6'], ['MIN', 'Minnesota', '#0c2340', '#78be20'],
    ['NOP', 'New Orleans', '#0c2340', '#c8102e'], ['NYK', 'New York', '#006bb6', '#f58426'], ['OKC', 'Oklahoma City', '#007ac1', '#ef3b24'],
    ['ORL', 'Orlando', '#0077c0', '#c4ced4'], ['PHI', 'Philadelphia', '#006bb6', '#ed174c'], ['PHX', 'Phoenix', '#1d1160', '#e56020'],
    ['POR', 'Portland', '#e03a3e', '#000000'], ['SAC', 'Sacramento', '#5a2d81', '#63727a'], ['SAS', 'San Antonio', '#c4ced4', '#000000'],
    ['TOR', 'Toronto', '#ce1141', '#000000'], ['UTA', 'Utah', '#002b5c', '#f9a01b'], ['WAS', 'Washington', '#002b5c', '#e31837'],
  ],
  MLS: [
    ['ATL', 'Atlanta', '#80000a', '#221f1f'], ['ATX', 'Austin', '#00b140', '#000000'], ['CLT', 'Charlotte', '#1a85c8', '#000000'],
    ['CHI', 'Chicago', '#ff0000', '#141946'], ['CIN', 'Cincinnati', '#f05323', '#263b80'], ['COL', 'Colorado', '#862633', '#8bb8e8'],
    ['CLB', 'Columbus', '#fedd00', '#000000'], ['DC', 'D.C.', '#000000', '#ef3e42'], ['DAL', 'Dallas', '#e81f3e', '#2a4076'],
    ['HOU', 'Houston', '#ff6b00', '#101820'], ['MIA', 'Miami', '#f7b5cd', '#231f20'], ['LA', 'LA (Galaxy)', '#00245d', '#ffd200'],
    ['LAFC', 'Los Angeles', '#000000', '#c39e6d'], ['MIN', 'Minnesota', '#8cd2f4', '#231f20'], ['MTL', 'Montréal', '#0033a1', '#000000'],
    ['NSH', 'Nashville', '#ece83a', '#1f1646'], ['NE', 'New England', '#0a2240', '#ce0e2d'], ['NYC', 'New York City', '#6cace4', '#041e42'],
    ['RBNY', 'New York (RB)', '#ed1e36', '#23326a'], ['ORL', 'Orlando', '#633492', '#fdE192'], ['PHI', 'Philadelphia', '#071b2c', '#b19b69'],
    ['POR', 'Portland', '#004812', '#ebe72b'], ['RSL', 'Salt Lake', '#b30838', '#013a81'], ['SD', 'San Diego', '#000000', '#c3a4ed'],
    ['SJ', 'San Jose', '#0d4c92', '#000000'], ['SEA', 'Seattle', '#5d9741', '#005595'], ['SKC', 'Kansas City', '#93b1d7', '#002f65'],
    ['STL', 'St. Louis', '#ec1458', '#001544'], ['TOR', 'Toronto', '#b81137', '#455560'], ['VAN', 'Vancouver', '#00245e', '#9dc2ea'],
  ],
};

export const LEAGUES = ['NFL', 'NBA', 'MLS'] as const;
