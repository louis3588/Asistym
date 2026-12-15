
type Props = {
    service: string;
    onClose: () => void;
}

export default function ServiceModal({service, onClose}: Props){
    
   if(service === "1Month"){
       
   } else if(service === "3Month"){
       
   } else if(service === "6Month"){
       
   } else if(service === "enterprise"){
       
   }
    
    return (
        <div className="client-modal-backdrop task-details-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
            <section className="task-details-modal" role="dialog" aria-modal="true" aria-labelledby="task-details-heading">
                
            </section>
        </div>
    )
} 