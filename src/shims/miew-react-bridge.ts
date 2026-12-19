import Miew from 'miew';
import MiewViewer from '__miew-react-original__';

if (typeof window !== 'undefined' && !window.Miew) {
  window.Miew = Miew;
}

export { Miew };
export default MiewViewer;
