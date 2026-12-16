import { getPartition as computePartition } from '@/lib/geometry/minRectPartition';

/** Runs the partition in the browser (it used to be an AWS Lambda call) and caches it for the page. */
export default async function getPartition(partitionCache: any, degSetIndex: number, index: number) {
    try {
        partitionCache[degSetIndex][index] = computePartition({ degSetIndex, index });
    } catch (error) {
        console.error('Error in getPartition:', error);
    }
}
