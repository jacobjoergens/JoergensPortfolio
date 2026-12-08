'use client'
import { useEffect, useState } from 'react';
import { init, compute, initPDB, init3obj, collectResults, scene } from './initThree.js'
import styles from "styles/pages/computational.module.css"
import Spinner from '@/components/layout/Spinner';
import GUI from '@/components/layout/GUI.js'
import { Mdx } from '@/components/mdx-components';
import ProjectHeader from '@/components/site/ProjectHeader';
import ProjectNav from '@/components/site/ProjectNav';
import Facts, { projectFacts } from '@/components/site/Facts';
import { getProject, getNeighbours } from '@/lib/projects';
import PdbSearchBar from '@/components/fetching/pdbSearch';


interface Option {
  label: string;
  value: string;
  description: string;
}

interface Parameters {
  Radius: any;
  'Charge Strength': any;
  'Trim Tolerance': any;
  'Smoothing Passes': any;
  Scale: any;
  pdbID: string;
}

export default function GrasshopperPage() {
  const [loading, setLoading] = useState(true);
  const [openGUI, setOpenGUI] = useState(false);
  const [firstRender, setFirstRender] = useState(true);
  const [paramValues, setParamValues] = useState<Parameters>({
    'Radius': 8.8,
    'Charge Strength': 0.50,
    'Trim Tolerance': 10,
    'Smoothing Passes': 0,
    'Scale': 2.0,
    'pdbID': initPDB,
  });
  const [displayValues, setDisplayValues] = useState({
    'Reflectivity': 1.00,
    'Roughness': 0.00,
    'Color': '#F7D498',
    'Material': 'metal',
  });

  const handleSelectChange = (atom_record: string) => {
    setParamValues(prevParamValues => ({
      ...prevParamValues,
      pdbID: atom_record,
    }));
  };

  const handleGUIChange = (modelParams: Parameters, displayParams: any) => {
    setParamValues(modelParams);
    setDisplayValues(displayParams);
  }

  useEffect(() => {
    const callCompute = async () => {
      await compute(paramValues, displayValues);

      if (scene && scene.children.length > 0) {
        setLoading(false);
      } else {
        callCompute();
      }
    };

    const stageThree = async () => {
      await init();
    };

    const runEffect = async () => {
      if (firstRender) {
        await stageThree(); // Wait for stageThree to complete
        collectResults(init3obj, displayValues);
        setFirstRender(false);
        setLoading(false);
      } else {
        setLoading(true);
        await callCompute(); // Wait for callCompute to complete
      }
    };

    runEffect(); // Run the async function

  }, [paramValues]);

  const toggleGUI = () => {
    if (openGUI == false) {
      document.body.style.overflowY = 'hidden';
    } else {
      document.body.style.overflowY = 'auto';
    }
    setOpenGUI(!openGUI);
  }

  const project = getProject('computational-design', 'protein-earrings')!;
  const { previous, next } = getNeighbours(project);

  // useEffect(() => {

  // }, []);

  return (
      <article className="project" id='mainContainer'>
        <ProjectHeader title={project.title} previous={previous} next={next} />
        <div className={styles.contentContainer}>
          <div className={styles.canvasGUI}>
            <div className={styles.canvasContainer} id='canvas-container'>
              {loading && <Spinner />}
              <button className={styles.toggleGUI} onClick={() => toggleGUI()}>Controls</button>
              <canvas className={styles.mainCanvas} id='canvas' />
              {/* {`$visibility: loading ? 'visible' : 'hidden' }`} */}
            </div>
            <GUI
              atomData={paramValues['pdbID']}
              handleGUIChange={handleGUIChange}
              openGUI={openGUI}
              toggle={toggleGUI}
            />
          </div>
          <div className={styles.searchcontainer}>
            <div className={styles.currentProtein}>Protein Data Bank Search:</div>
            <div className={styles.pdbSearch}>
              <PdbSearchBar setAtomData={handleSelectChange} />
            </div>
          </div>
        </div>
        <div className="project-body">
          <Facts facts={projectFacts(project)} />
          <div className="prose">
            <p>{project.description}</p>
            <p>Check out my online storefront, <a href='https://www.deinansatz.com'>dein Ansatz</a>, for a new, improved and fuller tool!</p>
            <Mdx code={project.code} />
          </div>
        </div>
        <ProjectNav previous={previous} next={next} />
      </article>
  );
}
