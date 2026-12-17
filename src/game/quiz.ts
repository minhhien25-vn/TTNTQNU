import { createRng, shuffleSeeded } from './rng.ts';
import type { AIDifficulty } from './types.ts';

export type QuizQuestionCategory = 'math' | 'knowledge' | 'quote' | 'flag' | 'capital';

export interface QuizQuestion {
  id: string;
  category: QuizQuestionCategory;
  prompt: string;
  flagImage?: string;
  options: [string, string, string, string];
  correctIndex: number;
}

const FLAG_BANK: Array<{
  flagImage: string;
  options: [string, string, string, string];
  correctIndex: number;
}> = [
  { flagImage: '/flags/f03.svg', options: ['Ý', 'Hà Lan', 'Pháp', 'Nga'], correctIndex: 2 },
  { flagImage: '/flags/f04.svg', options: ['Bỉ', 'Đức', 'Áo', 'Tây Ban Nha'], correctIndex: 1 },
  { flagImage: '/flags/f05.svg', options: ['Ý', 'Ireland', 'Mexico', 'Hungary'], correctIndex: 0 },
  { flagImage: '/flags/f07.svg', options: ['Argentina', 'Colombia', 'Bồ Đào Nha', 'Brazil'], correctIndex: 3 },
  { flagImage: '/flags/f08.svg', options: ['Úc', 'New Zealand', 'Vương quốc Anh', 'Iceland'], correctIndex: 2 },
  { flagImage: '/flags/f09.svg', options: ['Thụy Sĩ', 'Đan Mạch', 'Na Uy', 'Georgia'], correctIndex: 0 },
  { flagImage: '/flags/f11.svg', options: ['New Zealand', 'Vương quốc Anh', 'Úc', 'Fiji'], correctIndex: 2 },
];

const CAPITAL_BANK: Array<{
  flagImage: string;
  country: string;
  options: [string, string, string, string];
  correctIndex: number;
}> = [
  { flagImage: '/flags/f17.svg', country: 'Bồ Đào Nha', options: ['Porto', 'Faro', 'Lisbon', 'Coimbra'], correctIndex: 2 },
  { flagImage: '/flags/f19.svg', country: 'Hy Lạp', options: ['Athens', 'Thessaloniki', 'Sparta', 'Santorini'], correctIndex: 0 },
  { flagImage: '/flags/f20.svg', country: 'Ai Cập', options: ['Alexandria', 'Cairo', 'Luxor', 'Giza'], correctIndex: 1 },
  { flagImage: '/flags/f22.svg', country: 'Argentina', options: ['Córdoba', 'Rosario', 'Mendoza', 'Buenos Aires'], correctIndex: 3 },
  { flagImage: '/flags/f23.svg', country: 'Na Uy', options: ['Oslo', 'Bergen', 'Stockholm', 'Copenhagen'], correctIndex: 0 },
  { flagImage: '/flags/f24.svg', country: 'Phần Lan', options: ['Tampere', 'Helsinki', 'Tallinn', 'Reykjavík'], correctIndex: 1 },
  { flagImage: '/flags/f25.svg', country: 'Ba Lan', options: ['Kraków', 'Gdańsk', 'Warsaw', 'Wrocław'], correctIndex: 2 },
  { flagImage: '/flags/f28.svg', country: 'Philippines', options: ['Cebu', 'Manila', 'Davao', 'Quezon City'], correctIndex: 1 },
];

const QUOTE_BANK: Array<{ prompt: string; options: [string, string, string, string]; correctIndex: number }> = [
  { prompt: '"Government of the people, by the people, for the people"\n(Chính quyền của dân, do dân và vì dân)\nCâu nói đó là của ai?', options: ['Abraham Lincoln', 'George Washington', 'Thomas Jefferson', 'Franklin D. Roosevelt'], correctIndex: 0 },
  { prompt: '"Veni, vidi, vici"\n(Tôi đến, tôi thấy, tôi chinh phục)\nCâu nói đó là của ai?', options: ['Julius Caesar', 'Alexander Đại đế', 'Napoleon Bonaparte', 'Augustus'], correctIndex: 0 },
  { prompt: '"All animals are equal, but some animals are more equal than others"\n(Mọi con vật đều bình đẳng, nhưng một số con vật bình đẳng hơn những con khác)\nCâu nói đó là của ai?', options: ['George Orwell', 'Aldous Huxley', 'Ray Bradbury', 'Charles Dickens'], correctIndex: 0 },
  { prompt: '"Now I am become Death, the destroyer of worlds"\nCâu nói đó gắn liền với ai?', options: ['J. Robert Oppenheimer', 'Albert Einstein', 'Enrico Fermi', 'Richard Feynman'], correctIndex: 0 },
  { prompt: '"Power tends to corrupt, and absolute power corrupts absolutely"\n(Quyền lực có xu hướng tha hóa con người, và quyền lực tuyệt đối thì tha hóa tuyệt đối)\nCâu nói đó là của ai?', options: ['Lord Acton', 'Niccolò Machiavelli', 'Montesquieu', 'Thomas Hobbes'], correctIndex: 0 },
  { prompt: '"I think, therefore I am"\n(Tôi tư duy, nên tôi tồn tại)\nCâu nói đó là của ai?', options: ['René Descartes', 'Immanuel Kant', 'Aristotle', 'Socrates'], correctIndex: 0 },
  { prompt: '"Stay hungry, stay foolish"\nCâu nói đó gắn liền với ai?', options: ['Steve Jobs', 'Bill Gates', 'Elon Musk', 'Jeff Bezos'], correctIndex: 0 },
  { prompt: '"Knowledge is power"\n(Tri thức là sức mạnh)\nCâu nói đó là của ai?', options: ['Francis Bacon', 'Isaac Newton', 'John Locke', 'Voltaire'], correctIndex: 0 },
  { prompt: '"Ask not what your country can do for you; ask what you can do for your country"\n(Đừng hỏi Tổ quốc đã làm gì cho ta, mà hãy hỏi ta đã làm gì cho Tổ quốc hôm nay)\nCâu nói đó là của ai?', options: ['John F. Kennedy', 'Abraham Lincoln', 'Winston Churchill', 'Franklin D. Roosevelt'], correctIndex: 0 },
  { prompt: '"Hãy cho tôi một điểm tựa, tôi sẽ nhấc bổng Trái Đất"\nCâu nói đó là của ai?', options: ['Archimedes', 'Aristotle', 'Euclid', 'Pythagoras'], correctIndex: 0 },
  { prompt: '"Dù sao thì Trái Đất vẫn quay"\nCâu nói đó gắn liền với ai?', options: ['Galileo Galilei', 'Nicolaus Copernicus', 'Johannes Kepler', 'Isaac Newton'], correctIndex: 0 },
  { prompt: '"Eureka!"\n(Tìm thấy rồi!)\nCâu cảm thán đó gắn liền với nhà bác học Hy Lạp cổ đại nào?', options: ['Archimedes', 'Socrates', 'Plato', 'Hippocrates'], correctIndex: 0 },
  { prompt: '"Một đốm lửa nhỏ có thể đốt cháy cả thảo nguyên"\nCâu nói đó là của ai?', options: ['Mao Trạch Đông', 'Đặng Tiểu Bình', 'Chu Ân Lai', 'Tôn Trung Sơn'], correctIndex: 0 },
  { prompt: '"Mèo trắng hay mèo đen không quan trọng, miễn là bắt được chuột"\nCâu nói đó là của ai?', options: ['Đặng Tiểu Bình', 'Mao Trạch Đông', 'Giang Trạch Dân', 'Chu Dung Cơ'], correctIndex: 0 },
];

const KNOWLEDGE_BANK: Array<{ prompt: string; options: [string, string, string, string]; correctIndex: number }> = [
  { prompt: 'Hành tinh nào gần Mặt Trời nhất trong Hệ Mặt Trời?', options: ['Sao Thủy', 'Sao Kim', 'Sao Hỏa', 'Sao Mộc'], correctIndex: 0 },
  { prompt: 'Nguyên tố hóa học có ký hiệu Au là gì?', options: ['Bạc', 'Vàng', 'Nhôm', 'Đồng'], correctIndex: 1 },
  { prompt: 'Đỉnh núi cao nhất Việt Nam nằm ở dãy núi nào?', options: ['Trường Sơn', 'Hoàng Liên Sơn', 'Bạch Mã', 'Đông Triều'], correctIndex: 1 },
  { prompt: 'Âm thanh truyền nhanh nhất trong môi trường nào sau đây?', options: ['Chân không', 'Không khí', 'Nước', 'Thép'], correctIndex: 3 },
  { prompt: 'Tổng số góc trong của một hình lục giác đều là bao nhiêu độ?', options: ['540°', '720°', '900°', '360°'], correctIndex: 1 },
  { prompt: 'Thủ đô của đất nước Nhật Bản là thành phố nào?', options: ['Kyoto', 'Osaka', 'Tokyo', 'Sapporo'], correctIndex: 2 },
  { prompt: 'Loài động vật nào có tốc độ chạy trên cạn nhanh nhất thế giới?', options: ['Sư tử', 'Báo săn', 'Linh dương', 'Ngựa đua'], correctIndex: 1 },
  { prompt: 'Sông nào dài nhất khu vực Đông Nam Á?', options: ['Sông Hồng', 'Sông Mê Kông', 'Sông Irrawaddy', 'Sông Salween'], correctIndex: 1 },
  { prompt: 'Một byte tiêu chuẩn gồm bao nhiêu bit?', options: ['4 bit', '8 bit', '16 bit', '32 bit'], correctIndex: 1 },
  { prompt: 'Ánh sáng mất khoảng bao lâu để đi từ Mặt Trời tới Trái Đất?', options: ['8 giây', '8 phút', '80 phút', '8 giờ'], correctIndex: 1 },
  { prompt: 'Tác giả của tác phẩm "Truyện Kiều" là ai?', options: ['Nguyễn Trãi', 'Nguyễn Du', 'Hồ Xuân Hương', 'Nguyễn Đình Chiểu'], correctIndex: 1 },
  { prompt: 'Nhiệt độ sôi của nước tinh khiết ở áp suất tiêu chuẩn 1 atm là?', options: ['90°C', '95°C', '100°C', '110°C'], correctIndex: 2 },
  { prompt: 'Đại dương lớn nhất trên Trái Đất là đại dương nào?', options: ['Đại Tây Dương', 'Ấn Độ Dương', 'Thái Bình Dương', 'Bắc Băng Dương'], correctIndex: 2 },
  { prompt: 'Số nguyên tố chẵn duy nhất là số nào?', options: ['0', '2', '4', '6'], correctIndex: 1 },
  { prompt: 'Quốc gia nào có diện tích lớn nhất thế giới?', options: ['Canada', 'Trung Quốc', 'Hoa Kỳ', 'Nga'], correctIndex: 3 },
  { prompt: 'Cơ quan nào trong cơ thể người đảm nhiệm việc bơm máu đi khắp cơ thể?', options: ['Phổi', 'Gan', 'Tim', 'Thận'], correctIndex: 2 },
  { prompt: 'Đơn vị đo cường độ dòng điện trong hệ SI là gì?', options: ['Volt', 'Ohm', 'Ampere', 'Watt'], correctIndex: 2 },
  { prompt: 'Kim cương được cấu tạo hoàn toàn từ nguyên tố nào?', options: ['Silic', 'Carbon', 'Nitơ', 'Sắt'], correctIndex: 1 },
  { prompt: 'Ngôn ngữ lập trình nào được tạo ra cùng với trình duyệt web năm 1995?', options: ['Python', 'JavaScript', 'Rust', 'Swift'], correctIndex: 1 },
  // Kiến thức bổ sung
  { prompt: 'Thế vận hội Olympic hiện đại đầu tiên tổ chức ở đâu và vào năm nào?', options: ['Athens (Hy Lạp), 1896', 'Paris (Pháp), 1900', 'London (Anh), 1908', 'Rome (Ý), 1892'], correctIndex: 0 },
  { prompt: 'Một bàn cờ vua có bao nhiêu ô?', options: ['48 ô', '64 ô', '81 ô', '100 ô'], correctIndex: 1 },
  { prompt: 'Chiến tranh thế giới thứ hai kết thúc vào năm nào?', options: ['1942', '1944', '1945', '1947'], correctIndex: 2 },
  { prompt: 'Kim loại nào dẫn điện tốt nhất?', options: ['Đồng', 'Vàng', 'Bạc', 'Nhôm'], correctIndex: 2 },
  { prompt: 'Quốc gia nào đông dân nhất thế giới hiện nay?', options: ['Trung Quốc', 'Ấn Độ', 'Hoa Kỳ', 'Indonesia'], correctIndex: 1 },
  { prompt: 'Quốc gia nào nhỏ nhất thế giới?', options: ['Monaco', 'San Marino', 'Vatican', 'Liechtenstein'], correctIndex: 2 },
  // Kiến thức Việt Nam & Trung Quốc
  { prompt: 'Di sản thiên nhiên thế giới Vịnh Hạ Long thuộc tỉnh nào?', options: ['Quảng Ninh', 'Hải Phòng', 'Thanh Hóa', 'Khánh Hòa'], correctIndex: 0 },
  { prompt: 'Bốn phát minh lớn của Trung Quốc cổ đại gồm làm giấy, la bàn, thuốc súng và phát minh nào?', options: ['Kỹ thuật in', 'Đồng hồ cơ', 'Kính thiên văn', 'Máy hơi nước'], correctIndex: 0 },
  { prompt: 'Hang động tự nhiên lớn nhất thế giới (Sơn Đoòng) nằm ở tỉnh nào của Việt Nam?', options: ['Quảng Bình', 'Ninh Bình', 'Thanh Hóa', 'Nghệ An'], correctIndex: 0 },
  { prompt: 'Đảo nào có diện tích lớn nhất Việt Nam?', options: ['Phú Quốc', 'Cát Bà', 'Lý Sơn', 'Côn Đảo'], correctIndex: 0 },
  { prompt: 'Thành phố nào là trung tâm tài chính lớn nhất và đông dân nhất Trung Quốc?', options: ['Thượng Hải', 'Bắc Kinh', 'Quảng Châu', 'Thâm Quyến'], correctIndex: 0 },
  { prompt: 'Đập thủy điện lớn nhất thế giới ở Trung Quốc tên là gì?', options: ['Đập Tam Hiệp', 'Đập Bạch Hạc Than', 'Đập Cát Châu Bá', 'Đập Nhị Than'], correctIndex: 0 },
  { prompt: 'Tết cổ truyền của Trung Quốc gọi là gì?', options: ['Xuân Tiết', 'Trung Thu', 'Đoan Ngọ', 'Thanh Minh'], correctIndex: 0 },
  { prompt: 'Tác phẩm nào sau đây thuộc Tứ đại danh tác của văn học cổ điển Trung Hoa?', options: ['Tam Quốc Diễn Nghĩa', 'Phong Thần Diễn Nghĩa', 'Liêu Trai Chí Dị', 'Kim Bình Mai'], correctIndex: 0 },
  { prompt: 'Tác phẩm nào sau đây thuộc Tứ đại danh tác của văn học cổ điển Trung Hoa?', options: ['Thủy Hử', 'Đông Chu Liệt Quốc', 'Nho Lâm Ngoại Sử', 'Bình Sơn Lãnh Yến'], correctIndex: 0 },
  { prompt: 'Tác phẩm nào sau đây thuộc Tứ đại danh tác của văn học cổ điển Trung Hoa?', options: ['Tây Du Ký', 'Sở Lưu Hương', 'Bạch Xà Truyện', 'Kính Hoa Duyên'], correctIndex: 0 },
  { prompt: 'Tác phẩm nào sau đây thuộc Tứ đại danh tác của văn học cổ điển Trung Hoa?', options: ['Hồng Lâu Mộng', 'Mẫu Đơn Đình', 'Tây Sương Ký', 'Trường Sinh Điện'], correctIndex: 0 },
  { prompt: 'Đường bờ biển Việt Nam dài khoảng bao nhiêu?', options: ['3.260 km', '1.650 km', '2.150 km', '4.510 km'], correctIndex: 0 },
  { prompt: 'Trận Bạch Đằng năm 1288 do ai chỉ huy chống quân Nguyên Mông?', options: ['Trần Hưng Đạo', 'Ngô Quyền', 'Lê Hoàn', 'Lý Thường Kiệt'], correctIndex: 0 },
  { prompt: 'Trung Quốc giáp bao nhiêu nước trên đất liền?', options: ['14 nước', '10 nước', '12 nước', '16 nước'], correctIndex: 0 },
  { prompt: 'Cách mạng Tân Hợi năm 1911 do ai lãnh đạo?', options: ['Tôn Trung Sơn', 'Khang Hữu Vi', 'Lương Khải Siêu', 'Viên Thế Khải'], correctIndex: 0 },
  // Khoa học, Tự nhiên & Địa lý thế giới
  { prompt: 'Khí nào chiếm tỷ lệ lớn nhất trong khí quyển Trái Đất?', options: ['Nitơ', 'Oxy', 'Carbon dioxide', 'Argon'], correctIndex: 0 },
  { prompt: 'Hành tinh nào có kích thước lớn nhất trong Hệ Mặt Trời?', options: ['Sao Mộc', 'Sao Thổ', 'Sao Thiên Vương', 'Sao Hải Vương'], correctIndex: 0 },
  { prompt: 'Cơ quan nào có diện tích và khối lượng lớn nhất trên cơ thể người?', options: ['Da', 'Gan', 'Phổi', 'Ruột non'], correctIndex: 0 },
  { prompt: 'Nguyên tố hóa học có ký hiệu Fe là gì?', options: ['Sắt', 'Đồng', 'Chì', 'Kẽm'], correctIndex: 0 },
  { prompt: 'Đơn vị đo tần số trong hệ đo lường quốc tế SI là gì?', options: ['Hertz', 'Joule', 'Newton', 'Pascal'], correctIndex: 0 },
  { prompt: 'Dãy núi nào dài nhất trên đất liền thế giới?', options: ['Andes', 'Himalaya', 'Rocky', 'Alps'], correctIndex: 0 },
  { prompt: 'Sa mạc nóng lớn nhất trên Trái Đất là sa mạc nào?', options: ['Sahara', 'Gobi', 'Kalahari', 'Atacama'], correctIndex: 0 },
  { prompt: 'Kênh đào nào nối liền Biển Đỏ với Biển Địa Trung Hải?', options: ['Kênh đào Suez', 'Kênh đào Panama', 'Kênh đào Kiel', 'Kênh đào Corinth'], correctIndex: 0 },
  // Việt Nam (bổ sung)
  { prompt: 'Hồ nước ngọt tự nhiên lớn nhất Việt Nam là hồ nào?', options: ['Hồ Ba Bể', 'Hồ Dầu Tiếng', 'Hồ Thác Bà', 'Hồ Trị An'], correctIndex: 0 },
  { prompt: 'Kinh đô của nhà nước Âu Lạc dưới thời An Dương Vương đặt tại đâu?', options: ['Cổ Loa', 'Hoa Lư', 'Thăng Long', 'Phú Xuân'], correctIndex: 0 },
  { prompt: 'Tập thơ "Nhật ký trong tù" của Chủ tịch Hồ Chí Minh được viết bằng ngôn ngữ nào?', options: ['Chữ Hán', 'Chữ Quốc ngữ', 'Chữ Nôm', 'Tiếng Pháp'], correctIndex: 0 },
  // Trung Quốc (bổ sung)
  { prompt: 'Nước Cộng hòa Nhân dân Trung Hoa được thành lập vào năm nào?', options: ['1949', '1911', '1945', '1954'], correctIndex: 0 },
  { prompt: 'Đơn vị tiền tệ chính thức của Trung Quốc là gì?', options: ['Nhân dân tệ', 'Yên', 'Won', 'Đô la Hồng Kông'], correctIndex: 0 },
  { prompt: 'Chức vụ có thực quyền cao nhất trong hệ thống chính trị Trung Quốc là gì?', options: ['Tổng Bí thư', 'Chủ tịch nước', 'Thủ tướng Quốc vụ viện', 'Chủ tịch Chính hiệp'], correctIndex: 0 },
  { prompt: 'Ai được mệnh danh là "Tổng công trình sư" của công cuộc Cải cách Mở cửa Trung Quốc năm 1978?', options: ['Đặng Tiểu Bình', 'Mao Trạch Đông', 'Chu Ân Lai', 'Giang Trạch Dân'], correctIndex: 0 },
  { prompt: 'Đặc khu hành chính nào của Trung Quốc được Vương quốc Anh trao trả vào năm 1997?', options: ['Hồng Kông', 'Ma Cao', 'Hải Nam', 'Hạ Môn'], correctIndex: 0 },
  { prompt: 'Thành phố nào là đặc khu kinh tế tiêu biểu đầu tiên của Trung Quốc trong đợt mở cửa năm 1980?', options: ['Thâm Quyến', 'Thượng Hải', 'Quảng Châu', 'Hàng Châu'], correctIndex: 0 },
  { prompt: 'Trạm vũ trụ do Trung Quốc tự xây dựng và vận hành trên quỹ đạo Trái Đất tên là gì?', options: ['Thiên Cung', 'Thần Châu', 'Hằng Nga', 'Trường Chinh'], correctIndex: 0 },
  { prompt: 'Hệ thống định vị vệ tinh toàn cầu (tương đương GPS) do Trung Quốc phát triển tên là gì?', options: ['Bắc Đẩu', 'Thiên Cung', 'Thiên Vấn', 'Thần Châu'], correctIndex: 0 },
  { prompt: 'Lãnh đạo Trung Quốc nào từng tuyên bố "dạy cho Việt Nam một bài học" trước chiến tranh biên giới 1979?', options: ['Đặng Tiểu Bình', 'Mao Trạch Đông', 'Hoa Quốc Phong', 'Giang Trạch Dân'], correctIndex: 0 },
  { prompt: 'Trung Quốc chính thức gia nhập Tổ chức Thương mại Thế giới (WTO) vào năm nào?', options: ['2001', '1995', '1998', '2008'], correctIndex: 0 },
  { prompt: 'Sáng kiến kết nối hạ tầng và thương mại toàn cầu do Trung Quốc khởi xướng tên là gì?', options: ['Vành đai và Con đường', 'Con đường Gia vị mới', 'Hành lang Thái Bình Dương', 'Liên minh Á – Âu'], correctIndex: 0 },
  { prompt: 'Thế vận hội Olympic Mùa hè đầu tiên tại Trung Quốc diễn ra ở Bắc Kinh vào năm nào?', options: ['2008', '2000', '2004', '2012'], correctIndex: 0 },
  // Hoa Kỳ
  { prompt: 'Tổng thống Mỹ duy nhất trong lịch sử từng từ chức khi đang đương nhiệm là ai?', options: ['Richard Nixon', 'Bill Clinton', 'Jimmy Carter', 'Gerald Ford'], correctIndex: 0 },
  { prompt: 'Tổng thống Mỹ nào từng đắc cử tới 4 nhiệm kỳ liên tiếp?', options: ['Franklin D. Roosevelt', 'Theodore Roosevelt', 'Abraham Lincoln', 'Dwight D. Eisenhower'], correctIndex: 0 },
  { prompt: 'Tổng thống đầu tiên của Hoa Kỳ là ai?', options: ['George Washington', 'Thomas Jefferson', 'John Adams', 'Benjamin Franklin'], correctIndex: 0 },
  { prompt: 'Hoa Kỳ mua vùng đất Alaska từ quốc gia nào?', options: ['Nga', 'Anh', 'Pháp', 'Canada'], correctIndex: 0 },
  { prompt: 'Tượng Nữ thần Tự do tại New York là quà tặng từ quốc gia nào?', options: ['Pháp', 'Anh', 'Ý', 'Tây Ban Nha'], correctIndex: 0 },
  { prompt: 'Chữ "D.C." trong tên thủ đô Washington, D.C. là viết tắt của cụm từ nào?', options: ['District of Columbia', 'District of Capital', 'Department of Congress', 'Dominion of Columbia'], correctIndex: 0 },
  { prompt: 'Sứ mệnh nào của NASA đã đưa con người lần đầu đặt chân lên Mặt Trăng năm 1969?', options: ['Apollo 11', 'Apollo 13', 'Gemini 8', 'Voyager 1'], correctIndex: 0 },
  { prompt: 'Quốc gia nào có GDP cao nhất thế giới?', options: ['Hoa Kỳ', 'Trung Quốc', 'Đức', 'Nhật Bản'], correctIndex: 0 },
  { prompt: 'Đồng tiền nào hiện chiếm tỷ trọng lớn nhất trong dự trữ ngoại hối toàn cầu?', options: ['Đô la Mỹ', 'Euro', 'Bảng Anh', 'Nhân dân tệ'], correctIndex: 0 },
  { prompt: 'Ngân hàng Trung ương của Hoa Kỳ có tên gọi là gì?', options: ['Cục Dự trữ Liên bang', 'Ngân hàng Thế giới', 'Quỹ Tiền tệ Quốc tế', 'Bộ Tài chính Mỹ'], correctIndex: 0 },
  { prompt: 'Con phố nào ở New York được xem là biểu tượng của trung tâm tài chính Hoa Kỳ và thế giới?', options: ['Phố Wall', 'Đại lộ Số 5', 'Phố Broadway', 'Đại lộ Pennsylvania'], correctIndex: 0 },
  { prompt: 'Trung tâm công nghệ cao "Thung lũng Silicon" nằm ở tiểu bang nào của Hoa Kỳ?', options: ['California', 'Texas', 'New York', 'Washington'], correctIndex: 0 },
  { prompt: 'Theo Hiến pháp Hoa Kỳ hiện hành, một Tổng thống được bầu tối đa bao nhiêu nhiệm kỳ?', options: ['2 nhiệm kỳ', '1 nhiệm kỳ', '3 nhiệm kỳ', 'Không giới hạn'], correctIndex: 0 },
  { prompt: 'Tổng thống Mỹ nào đã ban hành Tuyên ngôn Giải phóng nô lệ vào năm 1863?', options: ['Abraham Lincoln', 'George Washington', 'Thomas Jefferson', 'Ulysses S. Grant'], correctIndex: 0 },
  { prompt: 'Căn cứ hải quân nào của Mỹ bị Nhật Bản tấn công bất ngờ ngày 7/12/1941, kéo Mỹ vào Thế chiến II?', options: ['Trân Châu Cảng', 'Vịnh Guantanamo', 'Đảo Midway', 'Căn cứ Norfolk'], correctIndex: 0 },
  { prompt: 'Trụ sở chính của Liên Hợp Quốc đặt tại thành phố nào của Hoa Kỳ?', options: ['New York', 'Washington, D.C.', 'San Francisco', 'Chicago'], correctIndex: 0 },
  { prompt: 'Vườn quốc gia đầu tiên trên thế giới (thành lập năm 1872 tại Mỹ) có tên là gì?', options: ['Yellowstone', 'Yosemite', 'Grand Canyon', 'Everglades'], correctIndex: 0 },
  { prompt: 'Tượng đài Núi Rushmore khắc chân dung bao nhiêu vị Tổng thống Hoa Kỳ?', options: ['4 vị', '3 vị', '5 vị', '6 vị'], correctIndex: 0 },
  { prompt: 'Loài chim nào là biểu tượng quốc gia chính thức của Hoa Kỳ?', options: ['Đại bàng đầu trắng', 'Chim ưng biển', 'Cắt lớn', 'Thần ưng California'], correctIndex: 0 },
  // Nga
  { prompt: 'Quốc gia nào sở hữu trữ lượng tài nguyên thiên nhiên ước tính lớn nhất thế giới?', options: ['Nga', 'Hoa Kỳ', 'Ả Rập Xê Út', 'Canada'], correctIndex: 0 },
  { prompt: 'Hồ nước ngọt sâu nhất và chứa lượng nước ngọt lớn nhất thế giới nằm ở Nga là hồ nào?', options: ['Hồ Baikal', 'Hồ Ladoga', 'Hồ Onega', 'Biển Caspi'], correctIndex: 0 },
  { prompt: 'Dãy núi nào ở Nga được xem là ranh giới tự nhiên phân chia hai châu lục Âu và Á?', options: ['Dãy Ural', 'Dãy Kavkaz', 'Dãy Altai', 'Dãy Alps'], correctIndex: 0 },
  { prompt: 'Tuyến đường sắt liên tục dài nhất thế giới nằm tại Nga có tên là gì?', options: ['Đường sắt xuyên Siberia', 'Đường sắt xuyên Canada', 'Đường sắt xuyên lục địa Mỹ', 'Đường sắt tốc hành Phương Đông'], correctIndex: 0 },
  { prompt: 'Lãnh thổ Liên bang Nga hiện trải dài qua bao nhiêu múi giờ chính thức?', options: ['11 múi giờ', '7 múi giờ', '9 múi giờ', '13 múi giờ'], correctIndex: 0 },
  { prompt: 'Vị Sa hoàng nào đã sáng lập thành phố Saint Petersburg năm 1703 để mở "cửa sổ nhìn ra châu Âu"?', options: ['Pyotr Đại đế', 'Ivan Bạo chúa', 'Ekaterina Đại đế', 'Nikolai II'], correctIndex: 0 },
  { prompt: 'Trận đánh bước ngoặt nào giai đoạn 1942–1943 tại Liên Xô đã đảo ngược cục diện Thế chiến thứ hai?', options: ['Trận Stalingrad', 'Trận Kursk', 'Trận Moskva', 'Trận Berlin'], correctIndex: 0 },
  { prompt: 'Ai là Tổng thống đầu tiên của Liên bang Nga sau khi Liên Xô tan rã năm 1991?', options: ['Boris Yeltsin', 'Mikhail Gorbachev', 'Vladimir Putin', 'Dmitry Medvedev'], correctIndex: 0 },
  { prompt: 'Hạ viện trong Quốc hội Liên bang Nga có tên gọi là gì?', options: ['Duma Quốc gia', 'Hội đồng Liên bang', 'Xô viết Tối cao', 'Điện Kremlin'], correctIndex: 0 },
  { prompt: 'Quần thể pháo đài lịch sử ở trung tâm Moskva và là nơi làm việc của Tổng thống Nga gọi là gì?', options: ['Điện Kremlin', 'Cung điện Mùa đông', 'Nhà thờ Thánh Basil', 'Quảng trường Đỏ'], correctIndex: 0 },
  { prompt: 'Nhà hóa học người Nga nào đã xây dựng Bảng tuần hoàn các nguyên tố hóa học năm 1869?', options: ['Dmitri Mendeleev', 'Mikhail Lomonosov', 'Ivan Pavlov', 'Andrei Sakharov'], correctIndex: 0 },
  { prompt: 'Bộ búp bê gỗ truyền thống nổi tiếng của Nga gồm nhiều con lồng vào nhau gọi là gì?', options: ['Matryoshka', 'Balalaika', 'Samovar', 'Ushanka'], correctIndex: 0 },
  // Kiến thức mở rộng (Khoa học, Vũ trụ, Lịch sử, Văn học, Tâm lý, Địa lý)
  { prompt: 'Việt Nam gia nhập ASEAN vào năm nào?', options: ['1995', '1991', '1997', '2000'], correctIndex: 0 },
  { prompt: 'Nguyên tố phổ biến nhất trong vũ trụ là gì?', options: ['Hydro', 'Heli', 'Oxy', 'Carbon'], correctIndex: 0 },
  { prompt: 'Hành tinh nào nóng nhất trong Hệ Mặt Trời?', options: ['Sao Kim', 'Sao Thủy', 'Sao Hỏa', 'Sao Mộc'], correctIndex: 0 },
  { prompt: 'Cơ thể người trưởng thành thường có bao nhiêu xương?', options: ['206 xương', '196 xương', '216 xương', '230 xương'], correctIndex: 0 },
  { prompt: 'Độ không tuyệt đối bằng bao nhiêu độ C?', options: ['-273,15°C', '-100°C', '-200°C', '-373,15°C'], correctIndex: 0 },
  { prompt: 'Vệ tinh nhân tạo đầu tiên của nhân loại tên là gì?', options: ['Sputnik 1', 'Explorer 1', 'Vostok 1', 'Voyager 1'], correctIndex: 0 },
  { prompt: 'Người đầu tiên bay vào vũ trụ là ai?', options: ['Yuri Gagarin', 'Neil Armstrong', 'Alexei Leonov', 'Alan Shepard'], correctIndex: 0 },
  { prompt: 'Foundry (hãng gia công chip bán dẫn) lớn nhất thế giới là công ty nào?', options: ['TSMC', 'Intel', 'Samsung Foundry', 'GlobalFoundries'], correctIndex: 0 },
  { prompt: 'Tác giả của tiểu thuyết "Số đỏ" là ai?', options: ['Vũ Trọng Phụng', 'Nam Cao', 'Ngô Tất Tố', 'Nguyễn Công Hoan'], correctIndex: 0 },
  { prompt: 'Ai là người phát minh ra World Wide Web (WWW)?', options: ['Tim Berners-Lee', 'Alan Turing', 'Vint Cerf', 'Linus Torvalds'], correctIndex: 0 },
  { prompt: 'Nữ hoàng đế duy nhất trong lịch sử Trung Quốc là ai?', options: ['Võ Tắc Thiên', 'Từ Hi Thái hậu', 'Lã Hậu', 'Dương Quý Phi'], correctIndex: 0 },
  { prompt: 'Vị hoàng đế cuối cùng của Trung Quốc là ai?', options: ['Phổ Nghi', 'Quang Tự', 'Đồng Trị', 'Hàm Phong'], correctIndex: 0 },
  { prompt: 'Nhà thơ đời Đường nào được mệnh danh là "Thi tiên"?', options: ['Lý Bạch', 'Đỗ Phủ', 'Bạch Cư Dị', 'Vương Duy'], correctIndex: 0 },
  { prompt: 'Tác giả của tác phẩm "AQ chính truyện" là ai?', options: ['Lỗ Tấn', 'Lão Xá', 'Ba Kim', 'Mạc Ngôn'], correctIndex: 0 },
  { prompt: 'Tuyên ngôn Độc lập Hoa Kỳ được thông qua vào ngày nào?', options: ['4/7/1776', '4/7/1775', '4/7/1789', '14/7/1789'], correctIndex: 0 },
  { prompt: 'Ai là tác giả chính soạn thảo Tuyên ngôn Độc lập Hoa Kỳ?', options: ['Thomas Jefferson', 'George Washington', 'Benjamin Franklin', 'John Adams'], correctIndex: 0 },
  { prompt: 'Ứng viên Tổng thống Hoa Kỳ cần tối thiểu bao nhiêu phiếu đại cử tri để thắng?', options: ['270 trên 538', '250 trên 500', '275 trên 538', '300 trên 538'], correctIndex: 0 },
  { prompt: 'Tác giả của tiểu thuyết "Tội ác và trừng phạt" là ai?', options: ['Fyodor Dostoevsky', 'Leo Tolstoy', 'Anton Chekhov', 'Alexander Pushkin'], correctIndex: 0 },
  { prompt: 'Ai là người soạn nhạc cho vở ballet "Hồ thiên nga"?', options: ['Pyotr Tchaikovsky', 'Sergei Rachmaninoff', 'Igor Stravinsky', 'Ludwig van Beethoven'], correctIndex: 0 },
  { prompt: 'Người phụ nữ đầu tiên bay vào vũ trụ là ai?', options: ['Valentina Tereshkova', 'Sally Ride', 'Svetlana Savitskaya', 'Mae Jemison'], correctIndex: 0 },
  { prompt: 'Kỳ quan nào là công trình duy nhất trong Bảy kỳ quan thế giới cổ đại còn tồn tại đến ngày nay?', options: ['Đại kim tự tháp Giza', 'Vườn treo Babylon', 'Tượng thần Mặt Trời ở Rhodes', 'Hải đăng Alexandria'], correctIndex: 0 },
  { prompt: 'Quốc gia nào đã đăng cai và đồng thời vô địch kỳ World Cup bóng đá nam đầu tiên năm 1930?', options: ['Uruguay', 'Argentina', 'Brazil', 'Ý'], correctIndex: 0 },
  { prompt: 'Trong tháp nhu cầu Maslow gồm 5 bậc kinh điển, bậc nhu cầu nằm ở đỉnh cao nhất là gì?', options: ['Nhu cầu tự thể hiện bản thân', 'Nhu cầu được tôn trọng', 'Nhu cầu xã hội', 'Nhu cầu an toàn'], correctIndex: 0 },
  { prompt: 'Trong tâm lý học, hiện tượng người có năng lực thấp ở một lĩnh vực lại thường đánh giá quá cao khả năng của bản thân gọi là hiệu ứng gì?', options: ['Hiệu ứng Dunning–Kruger', 'Hiệu ứng hào quang', 'Hiệu ứng đám đông', 'Hiệu ứng giả dược'], correctIndex: 0 },
  { prompt: '"Năm ánh sáng" là đơn vị dùng để đo đại lượng vật lý nào?', options: ['Khoảng cách', 'Thời gian', 'Vận tốc', 'Cường độ sáng'], correctIndex: 0 },
  { prompt: 'Nguyên lý triết học khuyên rằng giữa nhiều cách giải thích cùng một hiện tượng, nên ưu tiên giả thuyết đơn giản nhất có tên là gì?', options: ["Dao cạo Occam (Occam's razor)", 'Hiệu ứng cánh bướm', 'Nghịch lý Zeno', 'Nguyên lý bất định'], correctIndex: 0 },
  { prompt: 'Công trình lăng mộ bằng đá cẩm thạch trắng nổi tiếng tại Ấn Độ do Hoàng đế Shah Jahan xây dựng để tưởng nhớ vợ là Mumtaz Mahal tên là gì?', options: ['Taj Mahal', 'Pháo đài Đỏ', 'Angkor Wat', 'Đền Hoa Sen'], correctIndex: 0 },
  { prompt: 'Cự ly tiêu chuẩn chính thức của một cuộc thi chạy Marathon là bao nhiêu km?', options: ['42,195 km', '40,000 km', '41,500 km', '45,195 km'], correctIndex: 0 },
  { prompt: 'Con sông nào dài nhất nước Mỹ?', options: ['Sông Missouri', 'Sông Mississippi', 'Sông Colorado', 'Sông Yukon'], correctIndex: 0 },
  { prompt: 'Ai thực hiện chuyến bay có động cơ và điều khiển được đầu tiên năm 1903?', options: ['Anh em nhà Wright', 'Charles Lindbergh', 'Alberto Santos-Dumont', 'Leonardo da Vinci'], correctIndex: 0 },
  { prompt: 'Tiểu bang thứ 50 của Hoa Kỳ là bang nào?', options: ['Hawaii', 'Alaska', 'Arizona', 'New Mexico'], correctIndex: 0 },
  { prompt: 'Thượng viện Hoa Kỳ có bao nhiêu nghị sĩ?', options: ['100', '50', '435', '120'], correctIndex: 0 },
];

function shuffleOptions(
  options: [string, string, string, string],
  correctIndex: number,
  rng: () => number
): { options: [string, string, string, string]; correctIndex: number } {
  const tagged = options.map((text, i) => ({ text, isCorrect: i === correctIndex }));
  const mixed = shuffleSeeded(tagged, rng);
  return {
    options: [mixed[0].text, mixed[1].text, mixed[2].text, mixed[3].text],
    correctIndex: mixed.findIndex((o) => o.isCorrect),
  };
}

export function generateMathQuestion(rng: () => number, index: number): QuizQuestion {
  const kind = Math.floor(rng() * 4);
  let prompt = '';
  let answer = 0;

  if (kind === 0) {
    const a = 12 + Math.floor(rng() * 75);
    const b = 11 + Math.floor(rng() * 68);
    answer = a + b;
    prompt = `${a} + ${b} = ?`;
  } else if (kind === 1) {
    const a = 45 + Math.floor(rng() * 85);
    const b = 12 + Math.floor(rng() * (a - 15));
    answer = a - b;
    prompt = `${a} − ${b} = ?`;
  } else if (kind === 2) {
    const a = 4 + Math.floor(rng() * 14);
    const b = 3 + Math.floor(rng() * 11);
    answer = a * b;
    prompt = `${a} × ${b} = ?`;
  } else {
    const a = 3 + Math.floor(rng() * 9);
    const b = 4 + Math.floor(rng() * 8);
    const c = 5 + Math.floor(rng() * 20);
    answer = a * b + c;
    prompt = `${a} × ${b} + ${c} = ?`;
  }

  const distractors = new Set<number>([answer]);
  const offsets = [-12, -10, -4, -3, -2, -1, 1, 2, 3, 4, 10, 12];
  while (distractors.size < 4) {
    const off = offsets[Math.floor(rng() * offsets.length)];
    const candidate = answer + off;
    if (candidate > 0 && candidate !== answer) {
      distractors.add(candidate);
    }
  }

  const opts = shuffleSeeded(Array.from(distractors), rng);
  const correctIndex = opts.indexOf(answer);

  return {
    id: `math-${index}`,
    category: 'math',
    prompt,
    options: [String(opts[0]), String(opts[1]), String(opts[2]), String(opts[3])],
    correctIndex,
  };
}

export function getQuizQuestionKey(q: Pick<QuizQuestion, 'prompt' | 'flagImage'>): string {
  return q.flagImage ? `${q.prompt}|${q.flagImage}` : q.prompt;
}

export const QUIZ_FIXED_POOL_SIZE =
  FLAG_BANK.length + CAPITAL_BANK.length + QUOTE_BANK.length + KNOWLEDGE_BANK.length;

function prioritizeUnseen(
  items: QuizQuestion[],
  excludeKeys?: ReadonlySet<string>
): QuizQuestion[] {
  if (!excludeKeys || excludeKeys.size === 0) return items;
  const unseen: QuizQuestion[] = [];
  const seen: QuizQuestion[] = [];
  for (const q of items) {
    if (excludeKeys.has(getQuizQuestionKey(q))) seen.push(q);
    else unseen.push(q);
  }
  return [...unseen, ...seen];
}

export function generateQuizDeck(
  category: 'mixed' | 'math' | 'knowledge',
  seed: string | number,
  count = 15,
  excludeKeys?: ReadonlySet<string>
): QuizQuestion[] {
  const rng = createRng(seed);

  const shuffledKnowledge: QuizQuestion[] = shuffleSeeded(KNOWLEDGE_BANK, rng).map((item, idx) => {
    const { options, correctIndex } = shuffleOptions(item.options, item.correctIndex, rng);
    return {
      id: `know-${idx}`,
      category: 'knowledge',
      prompt: item.prompt,
      options,
      correctIndex,
    };
  });

  const shuffledQuotes: QuizQuestion[] = shuffleSeeded(QUOTE_BANK, rng).map((item, idx) => {
    const { options, correctIndex } = shuffleOptions(item.options, item.correctIndex, rng);
    return {
      id: `quote-${idx}`,
      category: 'quote',
      prompt: item.prompt,
      options,
      correctIndex,
    };
  });

  const shuffledFlags: QuizQuestion[] = shuffleSeeded(FLAG_BANK, rng).map((item, idx) => {
    const { options, correctIndex } = shuffleOptions(item.options, item.correctIndex, rng);
    return {
      id: `flag-${idx}`,
      category: 'flag',
      prompt: 'Đây là quốc kỳ của quốc gia nào?',
      flagImage: item.flagImage,
      options,
      correctIndex,
    };
  });

  const shuffledCapitals: QuizQuestion[] = shuffleSeeded(CAPITAL_BANK, rng).map((item, idx) => {
    const { options, correctIndex } = shuffleOptions(item.options, item.correctIndex, rng);
    return {
      id: `cap-${idx}`,
      category: 'capital',
      prompt: `Thủ đô của ${item.country} là thành phố nào?`,
      flagImage: item.flagImage,
      options,
      correctIndex,
    };
  });

  if (category === 'math') {
    return Array.from({ length: count }, (_, i) => generateMathQuestion(rng, i));
  }
  if (category === 'knowledge') {
    const combined = prioritizeUnseen(
      shuffleSeeded([...shuffledKnowledge, ...shuffledQuotes], rng),
      excludeKeys
    );
    return Array.from({ length: count }, (_, i) => combined[i % combined.length]);
  }

  // Mixed: at least 1 quote guaranteed, 0-1 math, and all remaining slots drawn uniformly
  // from the single combined pool (remaining quotes + knowledge + flags + capitals),
  // prioritizing questions not yet seen in recent matches (shuffle-bag).
  const orderedQuotes = prioritizeUnseen(shuffledQuotes, excludeKeys);
  const deck: QuizQuestion[] = [];
  const guaranteedQuotes = count >= 1 && orderedQuotes.length > 0 ? 1 : 0;
  const mathCount = count >= 6 ? (rng() < 0.4 ? 1 : 0) : 0;
  const remainingCount = Math.max(0, count - guaranteedQuotes - mathCount);

  if (guaranteedQuotes === 1) {
    deck.push(orderedQuotes[0]);
  }
  for (let i = 0; i < mathCount; i++) {
    deck.push(generateMathQuestion(rng, i));
  }

  const uniformPool = prioritizeUnseen(
    shuffleSeeded(
      [...orderedQuotes.slice(guaranteedQuotes), ...shuffledKnowledge, ...shuffledFlags, ...shuffledCapitals],
      rng
    ),
    excludeKeys
  );
  for (let i = 0; i < remainingCount; i++) {
    deck.push(uniformPool[i % uniformPool.length]);
  }

  return shuffleSeeded(deck, rng).slice(0, count);
}

export interface QuizPlayerState {
  playerId: string;
  slotIndex: number;
  points: number;
  correctCount: number;
  streak: number;
  totalResponseMs: number;
  alive: boolean;
  lastAnswerIndex: number | null;
  lastCorrect: boolean | null;
  lastResponseMs: number | null;
  lastPointsEarned: number;
}

export interface QuizBattleState {
  category: 'mixed' | 'math' | 'knowledge';
  timePerQSec: number;
  questions: QuizQuestion[];
  totalQuestions: number;
  currentIndex: number;
  phase: 'question' | 'reveal' | 'finished';
  questionStartedAt: number;
  questionDeadline: number;
  revealUntil: number;
  players: Record<string, QuizPlayerState>;
  winnerId: string | null;
}

export function calculateQuizPoints(remainingMs: number, totalMs: number, streak: number): number {
  const ratio = Math.max(0, Math.min(1, remainingMs / Math.max(1000, totalMs)));
  const base = 500;
  const speedBonus = Math.round(ratio * 500);
  const streakBonus = Math.min(200, Math.max(0, streak - 1) * 50);
  return base + speedBonus + streakBonus;
}

export function sortQuizStandings(players: QuizPlayerState[]): QuizPlayerState[] {
  return [...players].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    return a.totalResponseMs - b.totalResponseMs;
  });
}

export function createQuizBattleState(
  category: 'mixed' | 'math' | 'knowledge',
  timePerQSec: number,
  seed: string | number,
  playerIds: Array<{ id: string; slotIndex: number }>,
  now = Date.now(),
  excludeKeys?: ReadonlySet<string>
): QuizBattleState {
  const questions = generateQuizDeck(category, seed, 15, excludeKeys);
  const players: Record<string, QuizPlayerState> = {};
  for (const p of playerIds) {
    players[p.id] = {
      playerId: p.id,
      slotIndex: p.slotIndex,
      points: 0,
      correctCount: 0,
      streak: 0,
      totalResponseMs: 0,
      alive: true,
      lastAnswerIndex: null,
      lastCorrect: null,
      lastResponseMs: null,
      lastPointsEarned: 0,
    };
  }
  return {
    category,
    timePerQSec,
    questions,
    totalQuestions: questions.length,
    currentIndex: 0,
    phase: 'question',
    questionStartedAt: now,
    questionDeadline: now + timePerQSec * 1000,
    revealUntil: 0,
    players,
    winnerId: null,
  };
}

export function submitQuizAnswer(
  state: QuizBattleState,
  playerId: string,
  optionIndex: number,
  now = Date.now()
): QuizBattleState {
  if (state.phase !== 'question') return state;
  const player = state.players[playerId];
  if (!player || !player.alive || player.lastAnswerIndex !== null) return state;

  const q = state.questions[state.currentIndex];
  if (!q) return state;

  const isCorrect = optionIndex === q.correctIndex;
  const totalMs = state.timePerQSec * 1000;
  const responseMs = Math.max(150, Math.min(totalMs, now - state.questionStartedAt));

  const nextPlayers: Record<string, QuizPlayerState> = {
    ...state.players,
    [playerId]: {
      ...player,
      lastAnswerIndex: optionIndex,
      lastCorrect: isCorrect,
      lastResponseMs: responseMs,
    },
  };

  // Only resolve early once ALL active players have answered; otherwise timer keeps running
  const activePlayers = Object.values(nextPlayers).filter((p) => p.alive);
  const allAnswered = activePlayers.length > 0 && activePlayers.every((p) => p.lastAnswerIndex !== null);

  const updated: QuizBattleState = {
    ...state,
    players: nextPlayers,
  };

  if (allAnswered) {
    return resolveQuizRound(updated, now);
  }
  return updated;
}

export function resolveQuizRound(state: QuizBattleState, now = Date.now()): QuizBattleState {
  if (state.phase !== 'question') return state;

  const totalMs = state.timePerQSec * 1000;
  const nextPlayers: Record<string, QuizPlayerState> = {};

  for (const [id, p] of Object.entries(state.players)) {
    if (!p.alive) {
      nextPlayers[id] = { ...p, lastPointsEarned: 0 };
      continue;
    }

    if (p.lastCorrect === true) {
      const nextStreak = p.streak + 1;
      const respMs = p.lastResponseMs ?? totalMs;
      const remainingMs = Math.max(0, totalMs - respMs);
      const earned = calculateQuizPoints(remainingMs, totalMs, nextStreak);
      nextPlayers[id] = {
        ...p,
        points: p.points + earned,
        correctCount: p.correctCount + 1,
        streak: nextStreak,
        totalResponseMs: p.totalResponseMs + respMs,
        lastPointsEarned: earned,
      };
    } else {
      nextPlayers[id] = {
        ...p,
        streak: 0,
        lastPointsEarned: 0,
      };
    }
  }

  let winnerId: string | null = null;
  let phase: QuizBattleState['phase'] = 'reveal';

  if (state.currentIndex >= state.questions.length - 1) {
    phase = 'finished';
    const sorted = sortQuizStandings(Object.values(nextPlayers));
    if (
      sorted.length >= 2 &&
      sorted[0].points === sorted[1].points &&
      sorted[0].correctCount === sorted[1].correctCount
    ) {
      winnerId = null; // exact draw
    } else {
      winnerId = sorted[0]?.playerId ?? null;
    }
  }

  return {
    ...state,
    phase,
    revealUntil: now + 2000,
    players: nextPlayers,
    winnerId,
  };
}

export function advanceQuizQuestion(state: QuizBattleState, now = Date.now()): QuizBattleState {
  if (state.phase !== 'reveal') return state;
  const nextIndex = state.currentIndex + 1;
  if (nextIndex >= state.questions.length) {
    const sorted = sortQuizStandings(Object.values(state.players));
    const isDraw =
      sorted.length >= 2 &&
      sorted[0].points === sorted[1].points &&
      sorted[0].correctCount === sorted[1].correctCount;
    return {
      ...state,
      phase: 'finished',
      winnerId: isDraw ? null : (sorted[0]?.playerId ?? null),
    };
  }

  const nextPlayers: Record<string, QuizPlayerState> = {};
  for (const [id, p] of Object.entries(state.players)) {
    nextPlayers[id] = {
      ...p,
      lastAnswerIndex: null,
      lastCorrect: null,
      lastResponseMs: null,
      lastPointsEarned: 0,
    };
  }

  return {
    ...state,
    currentIndex: nextIndex,
    phase: 'question',
    questionStartedAt: now,
    questionDeadline: now + state.timePerQSec * 1000,
    players: nextPlayers,
  };
}

export function getQuizBotPlan(
  difficulty: AIDifficulty,
  correctIndex: number,
  rng: () => number = Math.random
): { delayMs: number; optionIndex: number } {
  let delayMs = 3000;
  let accuracy = 0.8;

  if (difficulty === 'easy') {
    delayMs = 4200 + rng() * 2600;
    accuracy = 0.6;
  } else if (difficulty === 'medium') {
    delayMs = 2600 + rng() * 1900;
    accuracy = 0.8;
  } else {
    delayMs = 1300 + rng() * 1300;
    accuracy = 0.92;
  }

  const isCorrect = rng() < accuracy;
  if (isCorrect) {
    return { delayMs: Math.round(delayMs), optionIndex: correctIndex };
  }
  const wrongs = [0, 1, 2, 3].filter((i) => i !== correctIndex);
  return {
    delayMs: Math.round(delayMs),
    optionIndex: wrongs[Math.floor(rng() * wrongs.length)],
  };
}
